import { existsSync } from "node:fs";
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
      await expect(page.getByRole("dialog")).toHaveCount(0, { timeout: 30000 });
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

test("撤销保留原件，超时后清除原件、书目和阅读进度", async ({ page }) => {
  await page.goto("/");
  await page.locator(".import-button").click();
  await page
    .locator("#import-files")
    .setInputFiles(resolve("public/samples/notes.md"));
  await page.getByRole("button", { name: "导入 1 本", exact: true }).click();
  const wall = page.locator(".wall-select");
  await expect(wall).toHaveCount(1);
  const id = await wall.getAttribute("data-focus-book");
  const { path } = await page.evaluate(() =>
    Reflect.get(window, "__TAURI_INTERNALS__").invoke("library_location"),
  );
  const object = resolve(path, "objects", id!);
  const rows = () =>
    page.evaluate(async (id) => {
      return Reflect.get(window, "__TAURI_INTERNALS__").invoke("select_books", {
        selection: { ids: [id] },
      });
    }, id);
  const remove = async () => {
    await page.locator("[data-book-menu]").click();
    await page.getByRole("menuitem", { name: "删除", exact: true }).click();
    await page.getByRole("button", { name: "删除 1 本书" }).click();
    await expect(wall).toHaveCount(0);
  };
  await remove();
  await page.reload();
  await page.getByRole("button", { name: "撤销" }).click();
  await expect(wall).toHaveCount(1);
  expect(existsSync(object)).toBe(true);
  expect(await rows()).toMatchObject([{ id, readingVersion: 1 }]);
  await remove();
  await expect.poll(rows, { timeout: 15000 }).toEqual([]);
  expect(existsSync(object)).toBe(false);
  await page.reload();
  await expect(wall).toHaveCount(0);
});

test("关闭应用期间到期的删除会在重开时完成", async ({ page }) => {
  const start = new Date("2030-01-01T00:00:00Z");
  await page.clock.setFixedTime(start);
  await page.goto("/");
  await page.locator(".import-button").click();
  await page
    .locator("#import-files")
    .setInputFiles(resolve("public/samples/notes.md"));
  await page.getByRole("button", { name: "导入 1 本", exact: true }).click();
  const book = page.locator(".wall-select");
  await expect(book).toHaveCount(1);
  const digest = await book.getAttribute("data-focus-book");
  const { path } = await page.evaluate(() =>
    Reflect.get(window, "__TAURI_INTERNALS__").invoke("library_location"),
  );
  const object = resolve(path, "objects", digest!);
  await page.locator("[data-book-menu]").click();
  await page.getByRole("menuitem", { name: "删除", exact: true }).click();
  await page.getByRole("button", { name: "删除 1 本书" }).click();
  await expect(book).toHaveCount(0);
  await page.goto("about:blank");
  expect(existsSync(object)).toBe(true);
  await page.clock.setFixedTime(new Date(start.getTime() + 9000));
  await page.goto("/");
  await expect.poll(() => existsSync(object)).toBe(false);
  await expect(page.getByRole("button", { name: "撤销" })).toHaveCount(0);
});
