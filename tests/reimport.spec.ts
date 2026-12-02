import { resolve } from "node:path";
import { test, expect } from "./chinese-library";

for (const filename of ["notes.md", "walden.epub", "pdf.pdf"]) {
  test(filename + " 删除后重新导入会回到书墙", async ({ page }) => {
    await page.goto("/");
    const wall = page.locator(".wall-select");
    async function importFile() {
      await page.locator(".import-button").click();
      await page
        .locator("#import-files")
        .setInputFiles(resolve("public/samples", filename));
      await page
        .getByRole("button", { name: "导入 1 本", exact: true })
        .click();
      await expect(page.getByRole("dialog")).toHaveCount(0);
    }
    await importFile();
    await expect(wall).toHaveCount(1);
    const id = await wall.getAttribute("data-focus-book");
    await page.locator("[data-book-menu]").click();
    await page.getByRole("menuitem", { name: "删除", exact: true }).click();
    await page.getByRole("button", { name: "删除 1 本书" }).click();
    await expect(wall).toHaveCount(0);
    await page.reload();
    await importFile();
    await expect(wall).toHaveCount(1);
    await expect(wall).toHaveAttribute("data-focus-book", id!);
    await expect(page.locator(".toast")).toHaveText("已导入 1 本书");
    await importFile();
    await expect(page.locator(".toast")).toHaveText(
      "已导入 0 本书，已跳过重复文件",
    );
    await page.reload();
    await expect(wall).toHaveCount(1);
    await expect(wall).toHaveAttribute("data-focus-book", id!);
  });
}
