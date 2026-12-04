import { resolve } from "node:path";
import { test, expect } from "./chinese-library";
import { pdfPages } from "./reader-surface";

test("导入 PDF 时优先采用 XMP 署名，保存作者并支持搜索", async ({ page }) => {
  await page.goto("/");
  await page.locator(".import-button").click();
  await page
    .locator("#import-files")
    .setInputFiles([
      resolve("tests/fixtures/xmp-authors.pdf"),
      resolve("tests/fixtures/info-author.pdf"),
      resolve("public/samples/pdf.pdf"),
    ]);
  await page.getByRole("button", { name: "导入 3 本", exact: true }).click();
  const card = (title: string) =>
    page
      .locator(".wall-select")
      .filter({ has: page.getByTitle(title, { exact: true }) });
  await expect(card("xmp-authors").locator(".wall-author")).toHaveText(
    "林墨、Ada Ng",
  );
  await expect(card("info-author").locator(".wall-author")).toHaveText(
    "Rivera, Elena",
  );
  await expect(card("pdf").locator(".wall-author")).toBeEmpty();

  await page.reload();
  await page.locator("#global-query").fill("Ada Ng");
  await expect(page.locator(".wall-title")).toHaveText(["xmp-authors"]);
  await card("xmp-authors").dblclick();
  await expect(
    pdfPages(page).first().contentFrame().getByText("First page"),
  ).toBeVisible();
  await page.locator(".reading-layer").focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".room-identity small")).toHaveText("林墨、Ada Ng");
  await page.getByRole("button", { name: "下一页", exact: true }).click();
  await expect(page.locator(".page-position")).toHaveText("第 2 页");
  await page.getByRole("button", { name: "返回书库" }).click();
  await card("xmp-authors").dblclick();
  await expect(
    pdfPages(page).first().contentFrame().getByText("Second page"),
  ).toBeVisible();
});
