import { markdown, columnCount } from "./reader-surface";
import { unzipSync, zipSync } from "fflate";
import { attachLibrary } from "./native-library";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { test, expect } from "./chinese-library";
test("export library and restore into a fresh local store", async ({
  page,
  browser,
}, info) => {
  await page.goto("/");
  await page.getByLabel("导入书籍", { exact: true }).click();
  await page.locator("#import-files").setInputFiles({
    name: "备份样本.md",
    mimeType: "text/markdown",
    buffer: Buffer.from("# 已恢复\n\n离线书库。"),
  });
  await page.getByRole("button", { name: "导入 1 本" }).click();
  await expect(
    page.getByRole("button", { name: "选择 备份样本", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "选择 备份样本", exact: true })
    .dblclick();
  await markdown(page).locator("h1").click();
  await page.getByRole("button", { name: "阅读排版", exact: true }).click();
  await page.getByRole("button", { name: "双屏", exact: true }).click();
  await page.getByRole("button", { name: "返回书库" }).click();
  await page.getByRole("button", { name: "设置", exact: true }).click();
  await page.getByRole("button", { name: "跟随系统" }).click();
  await page.getByRole("button", { name: "阅读排版", exact: true }).click();
  await page.getByRole("slider", { name: "字号" }).press("Home");
  await page.getByRole("slider", { name: "行距" }).press("Home");
  await page.getByRole("button", { name: "字体类别，衬线" }).click();
  await page.getByRole("menuitemradio", { name: "无衬线" }).click();
  const fontInput = page.locator('input[accept=".otf,.ttf,.woff2"]');
  await fontInput.setInputFiles("public/design/font-1.ttf");
  await expect(
    page.getByRole("button", { name: "字体，Sora（已导入）" }),
  ).toBeVisible();
  const replacement = await readFile("public/design/font-2.woff2");
  for (const [name, buffer] of [
    ["not-a-font.txt", replacement],
    ["document.ttf", Buffer.from("%PDF-1.7")],
  ] as const) {
    await fontInput.setInputFiles({ name, mimeType: "", buffer });
    await expect(page.locator("#toast-root")).toContainText(
      "请选择 OTF、TTF 或 WOFF2",
    );
    await expect(
      page.getByRole("button", { name: "字体，Sora（已导入）" }),
    ).toBeVisible();
  }
  await fontInput.setInputFiles({
    name: "replacement.WOFF2",
    mimeType: "",
    buffer: replacement,
  });
  const fontLabel = "字体，Bodoni Moda 11pt（已导入）";
  await expect(page.getByRole("button", { name: fontLabel })).toBeVisible();
  await page.getByRole("button", { name: "本地存储", exact: true }).click();
  await expect(page.getByRole("button", { name: "查看位置" })).toBeVisible();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "导出备份" }).click();
  const file = info.outputPath("library.zip");
  await (await download).saveAs(file);
  const entries = unzipSync(await readFile(file));
  expect(
    Buffer.from(entries["library.sqlite3"]).subarray(0, 16).toString(),
  ).toBe("SQLite format 3\0");
  const digest = (value: Buffer) =>
    createHash("sha256").update(value).digest("hex");
  const original = Buffer.from("# 已恢复\n\n离线书库。");
  const expected = [original, replacement].map(
    (bytes) => "objects/" + digest(bytes),
  );
  expect(Object.keys(entries).sort()).toEqual(
    ["library.sqlite3", ...expected].sort(),
  );
  expect(Buffer.from(entries[expected[0]])).toEqual(original);
  expect(Buffer.from(entries[expected[1]])).toEqual(replacement);
  const fresh = await browser.newPage({ baseURL: new URL(page.url()).origin });
  const close = await attachLibrary(fresh);
  try {
    await fresh.goto("/#settings");
    await fresh
      .getByRole("button", { name: "Local storage", exact: true })
      .click();
    const picker = fresh.locator('input[accept=".zip"]');
    await picker.setInputFiles({
      name: "invalid-db.zip",
      mimeType: "application/zip",
      buffer: Buffer.from(
        zipSync({ "library.sqlite3": new Uint8Array([1, 2]) }),
      ),
    });
    await expect(fresh.getByRole("status")).toContainText(
      "valid hearthread SQLite catalog",
    );
    const corrupt = { ...entries };
    delete corrupt[
      Object.keys(entries).find((key) => key.startsWith("objects/"))!
    ];
    await picker.setInputFiles({
      name: "broken.zip",
      mimeType: "application/zip",
      buffer: Buffer.from(zipSync(corrupt)),
    });
    await expect(fresh.getByRole("status")).toContainText(
      "verification failed",
    );
    await expect(fresh.locator("html")).toHaveAttribute("lang", "en");
    const { "library.sqlite3": snapshot, ...objects } = entries;
    await picker.setInputFiles({
      name: "old-name.zip",
      mimeType: "application/zip",
      buffer: Buffer.from(zipSync({ "catalog.sqlite3": snapshot, ...objects })),
    });
    await expect(fresh.getByRole("status")).toContainText(
      "valid hearthread SQLite catalog",
    );
    await picker.setInputFiles(file);
    await expect(fresh.getByRole("status")).toContainText("书库已恢复");
    await fresh.getByRole("button", { name: "外观", exact: true }).click();
    await expect(
      fresh.getByRole("button", { name: "跟随系统" }),
    ).toHaveAttribute("aria-pressed", "true");
    await fresh.getByRole("button", { name: "关闭面板" }).click();
    await fresh
      .getByRole("button", { name: "选择 备份样本", exact: true })
      .dblclick();
    await expect(markdown(fresh).locator("h1")).toHaveText("已恢复");
    await expect.poll(() => columnCount(fresh)).toBe(2);
    const paragraph = markdown(fresh).locator("p");
    await expect(paragraph).toHaveCSS("font-size", "12px");
    await expect(paragraph).toHaveCSS("line-height", "12px");
    await expect(paragraph).toHaveCSS("font-family", /UserReading.*system-ui/);
    await fresh.locator(".reading-layer").focus();
    await fresh.keyboard.press("Enter");
    await fresh.getByRole("button", { name: "阅读排版", exact: true }).click();
    await fresh.getByRole("button", { name: fontLabel }).click();
    await expect(
      fresh.getByRole("menuitemradio", { name: "Bodoni Moda 11pt（已导入）" }),
    ).toHaveAttribute("aria-checked", "true");
  } finally {
    await fresh.close();
    await close();
  }
});
