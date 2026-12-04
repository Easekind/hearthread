import { createHash } from "node:crypto";
import { readFile, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { unzipSync } from "fflate";
import { attachLibrary, expect, test, type Page } from "./native-library";

test("PDF shelf covers survive restart and regenerate from a restored original", async ({
  page,
  browser,
}, info) => {
  const source = resolve("tests/fixtures/xmp-authors.pdf");
  const digest = createHash("sha256")
    .update(await readFile(source))
    .digest("hex");
  const img = (view: Page) => view.locator(".wall-item img.import-cover");
  const ready = async (view: Page) => {
    await expect
      .poll(() =>
        img(view).evaluateAll((nodes) =>
          nodes.map((node) => (node as HTMLImageElement).naturalWidth),
        ),
      )
      .toEqual([320]);
  };
  let renders = 0;
  let originals = 0;
  page.on("request", (request) => {
    if (request.url().endsWith("/cache_pdf_cover")) renders++;
    if (request.url().endsWith("/" + digest) && request.method() === "GET")
      originals++;
  });
  await page.goto("/");
  await page.locator(".import-button").click();
  await page.locator("#import-files").setInputFiles(source);
  await page
    .getByRole("button", { name: "Import 1 book", exact: true })
    .click();
  await ready(page);
  expect(renders).toBe(1);
  const { path } = await page.evaluate(() =>
    Reflect.get(window, "__TAURI_INTERNALS__").invoke("library_location"),
  );
  const cached = join(path, "cache", "covers", digest + ".webp");
  const bytes = await readFile(cached);
  expect(bytes.toString("ascii", 0, 4)).toBe("RIFF");
  expect(bytes.toString("ascii", 8, 12)).toBe("WEBP");
  await page.reload();
  await ready(page);
  expect(renders).toBe(1);
  expect(originals).toBe(0);

  for (const missing of [true, false]) {
    if (missing) await rm(cached);
    else await writeFile(cached, "truncated cover");
    await page.reload();
    await ready(page);
    expect(await readFile(cached)).toEqual(bytes);
  }
  expect(renders).toBe(3);
  await page.goto("/#settings");
  await page
    .getByRole("button", { name: "Local storage", exact: true })
    .click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export backup" }).click();
  const zip = info.outputPath("library.zip");
  await (await download).saveAs(zip);
  expect(Object.keys(unzipSync(await readFile(zip))).sort()).toEqual([
    "library.sqlite3",
    "objects/" + digest,
  ]);

  const restored = await browser.newPage({
    baseURL: new URL(page.url()).origin,
  });
  const close = await attachLibrary(restored);
  try {
    await restored.goto("/#settings");
    await restored
      .getByRole("button", { name: "Local storage", exact: true })
      .click();
    await restored.locator('input[accept=".zip"]').setInputFiles(zip);
    await expect(restored.getByRole("status")).toContainText("restored");
    await restored.goto("/");
    await ready(restored);
    await restored.locator(".wall-select").dblclick();
    await expect(
      restored
        .frameLocator("foliate-fxl iframe:visible")
        .first()
        .getByText("First page"),
    ).toBeVisible();
  } finally {
    await restored.close();
    await close();
  }
});

test("a PDF with an unreadable first page keeps its shelf entry", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator(".import-button").click();
  await page.locator("#import-files").setInputFiles({
    name: "damaged.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.4\ntruncated"),
  });
  await page
    .getByRole("button", { name: "Import 1 book", exact: true })
    .click();
  await expect(page.locator(".wall-title")).toHaveText("damaged");
  await expect(page.locator(".wall-item .jacket-face")).toBeVisible();
  await page.reload();
  await expect(page.locator(".wall-item .jacket-face")).toBeVisible();
  await expect(page.locator(".wall-item img.import-cover")).toHaveCount(0);
});
