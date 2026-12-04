import { expect, test as base } from "./native-library";
import { sampleBooks, sampleFolders } from "./fixtures/sample-catalog";
export { expect };
export type { Page, Locator } from "./native-library";

// These scenarios compare the Chinese design or assert Chinese accessible names.
export const test = base.extend({
  page: async ({ page }, use) => {
    await page.goto("/#settings");
    await page.getByRole("button", { name: "Language", exact: true }).click();
    await page
      .getByRole("button", { name: "Interface language, English" })
      .click();
    await page.getByRole("menuitemradio", { name: "简体中文" }).click();
    await expect(page.locator("html")).toHaveAttribute("lang", "zh-CN");
    await page.goto("about:blank");
    await use(page);
  },
});

// Populate the disposable SQLite store for scenarios that exercise the sample editions.
export const sampleTest = test.extend({
  page: async ({ page }, use) => {
    await page.goto("/");
    await page.evaluate(
      async ({ books, folders }) => {
        const ipc = Reflect.get(window, "__TAURI_INTERNALS__").invoke;
        const { prefs, version } = await ipc("library_overview");
        await ipc("commit", {
          batch: {
            config: { prefs, version, folders },
            books: books.map((book) => ({ book, expected: 0 })),
            reading: books.map((book) => ({
              id: book.id,
              reading: book,
              expected: 0,
            })),
          },
        });
      },
      { books: sampleBooks, folders: sampleFolders },
    );
    await page.goto("about:blank");
    await use(page);
  },
});
