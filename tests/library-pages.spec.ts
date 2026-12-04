import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { zipSync, unzipSync, strFromU8, strToU8 } from "fflate";
import { attachLibrary, expect, test } from "./native-library";

test("wall scrolls in database pages and the table queries individual pages", async ({
  page,
}) => {
  const offsets: number[] = [];
  page.on("request", (r) => {
    if (r.url().endsWith("/query_books"))
      offsets.push(r.postDataJSON().query.offset);
  });
  await page.goto("/");
  await page.locator(".import-button").click();
  await page.locator("#import-files").setInputFiles(
    Array.from({ length: 53 }, (_, i) => ({
      name: `Notebook ${String(i + 1).padStart(2, "0")}.md`,
      mimeType: "text/markdown",
      buffer: Buffer.from("# Entry " + i),
    })),
  );
  await page
    .getByRole("button", { name: "Import 53 books", exact: true })
    .click();
  const wall = page.locator(".wall-item");
  await expect(wall).toHaveCount(24);
  await expect(page.locator(".heading-name")).toContainText("53");
  await wall.last().scrollIntoViewIfNeeded();
  await expect(wall).toHaveCount(48);
  await wall.last().scrollIntoViewIfNeeded();
  await expect(wall).toHaveCount(53);
  expect(
    new Set(
      await wall.evaluateAll((els) =>
        els.map((e) => e.getAttribute("data-wall-id")),
      ),
    ).size,
  ).toBe(53);
  expect(offsets).toEqual(expect.arrayContaining([0, 24, 48]));
  await page.locator(".view-switch button").nth(1).click();
  const rows = page.locator(".list-view tbody tr");
  await expect(rows).toHaveCount(24);
  const first = await rows.first().innerText();
  await page.getByRole("button", { name: "Next page" }).click();
  await expect(page.locator(".library-pagination")).toContainText("2 / 3");
  await expect(rows.first()).not.toHaveText(first);
  await page.getByRole("button", { name: "Next page" }).click();
  await expect(rows).toHaveCount(5);
  await expect(page.getByRole("button", { name: "Next page" })).toBeDisabled();
  const pendingQuery = page.waitForRequest("**/query_books");
  let releaseQuery!: () => void;
  const held = new Promise<void>((resolve) => {
    releaseQuery = resolve;
  });
  await page.route("**/query_books", async (route) => {
    await held;
    await route.fallback();
  });
  await page.locator("#global-query").fill("Notebook 01");
  await pendingQuery;
  try {
    expect(await rows.count()).toBe(5);
    await expect(page.locator(".library-pagination")).toContainText("3 / 3");
    await expect(page.locator(".heading-name")).toContainText("53");
  } finally {
    releaseQuery();
  }
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText("Notebook 01");
  await expect(page.locator(".library-pagination")).toHaveCount(0);
});

for (const level of [0, 6] as const) {
  test(`EPUB cover is read from its original ZIP range (level ${level})`, async ({
    page,
    browser,
  }, info) => {
    const archive = unzipSync(
      await readFile("tests/fixtures/four-chapters.epub"),
    );
    const image = await readFile("public/design/walden.jpg");
    archive["book.opf"] = strToU8(
      strFromU8(archive["book.opf"]).replace(
        "</manifest>",
        '<item id="cover" href="images/jacket.jpg" media-type="image/jpeg" properties="cover-image"/></manifest>',
      ),
    );
    archive["images/jacket.jpg"] = image;
    await page.goto("/");
    await page.locator(".import-button").click();
    await page.locator("#import-files").setInputFiles({
      name: "jacket.epub",
      mimeType: "application/epub+zip",
      buffer: Buffer.from(zipSync(archive, { level })),
    });
    await page
      .getByRole("button", { name: "Import 1 book", exact: true })
      .click();
    const cover = page.locator(".wall-item img.import-cover");
    await expect
      .poll(() =>
        cover.evaluateAll((imgs) =>
          imgs.some((img) => (img as HTMLImageElement).naturalWidth > 0),
        ),
      )
      .toBe(true);
    const result = await page.evaluate(async () => {
      const ipc = Reflect.get(window, "__TAURI_INTERNALS__").invoke;
      const {
        books: [book],
      } = await ipc("query_books", {
        query: {
          search: "",
          folder: "",
          sort: "added",
          locale: "en",
          offset: 0,
          limit: 1,
        },
      });
      const { path } = await ipc("library_location");
      const bytes = await ipc("cover_bytes", { id: book.id });
      return { book, path, bytes: Array.from(new Uint8Array(bytes)) };
    });
    expect(result.book.cover.method).toBe(level === 0 ? 0 : 8);
    expect(Buffer.from(result.bytes)).toEqual(image);
    expect(await readdir(path.join(result.path, "objects"))).toEqual([
      result.book.object,
    ]);
    await page.reload();
    await expect(cover).toBeVisible();
    if (level === 0) return;
    await page.goto("/#settings");
    await page
      .getByRole("button", { name: "Local storage", exact: true })
      .click();
    const download = page.waitForEvent("download");
    await page
      .locator(".setting-row button")
      .filter({ hasText: "Export backup" })
      .click();
    const backup = info.outputPath("jacket-backup.zip");
    await (await download).saveAs(backup);
    expect(Object.keys(unzipSync(await readFile(backup))).sort()).toEqual([
      "library.sqlite3",
      "objects/" + result.book.object,
    ]);
    const fresh = await browser.newPage({
      baseURL: new URL(page.url()).origin,
    });
    const close = await attachLibrary(fresh);
    try {
      await fresh.goto("/#settings");
      await fresh
        .getByRole("button", { name: "Local storage", exact: true })
        .click();
      await fresh.locator('input[accept=".zip"]').setInputFiles(backup);
      await expect(fresh.getByRole("status")).toContainText("restored");
      await fresh.goto("/");
      await expect
        .poll(() =>
          fresh
            .locator(".wall-item img")
            .evaluateAll((imgs) =>
              imgs.some((img) => (img as HTMLImageElement).naturalWidth > 0),
            ),
        )
        .toBe(true);
    } finally {
      await fresh.close();
      await close();
    }
  });
}
