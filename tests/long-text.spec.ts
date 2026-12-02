import { expect, test, type Locator, type Page } from "./native-library";
import {
  chapter,
  collection,
  filename,
  manuscript,
} from "./fixtures/long-text";

async function fits(element: Locator) {
  await expect(element).toBeVisible();
  expect(
    await element.evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThanOrEqual(1);
}

async function showTools(page: Page) {
  await expect(page.locator("foliate-paginator iframe").first()).toBeVisible();
  await expect(page.locator(".reader-loading")).toHaveCount(0);
  await page.locator(".reading-layer").focus();
  await page.keyboard.press("Enter");
}

for (const width of [320, 1024]) {
  test(
    "Long filenames, collections and chapters at " + width,
    async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto("/");
      const filter = page.getByRole("button", {
        name: /^Filter by collection/,
      });
      await filter.click();
      await page.getByRole("menuitem", { name: "New collection" }).click();
      const field = page.locator(".collection-editor input");
      await field.fill(collection);
      await field.press("Enter");
      const option = page.getByRole("menuitemradio", { name: collection });
      const label = option.locator("span");
      await expect(label).toHaveCSS("text-overflow", "ellipsis");
      expect(
        await label.evaluate((el) => el.scrollWidth > el.clientWidth),
      ).toBe(true);
      await option.click();

      const query =
        filename +
        "_AppendixPhotographicDocumentationAndHistoricMonumentRegistrationRecord";
      await page.locator("#global-query").fill(query);
      await expect(page.locator(".toolbar-summary")).toHaveAttribute(
        "title",
        query,
      );
      await fits(page.locator(".library-tools"));
      await fits(page.locator(".library-tool-actions"));
      await fits(page.locator(".manage-library"));
      if (width === 320) {
        await page.evaluate(() => {
          document.documentElement.style.fontSize = "200%";
        });
        await page.getByRole("button", { name: /^Sort books/ }).click();
        await page
          .getByRole("menuitemradio", { name: "Recently added" })
          .click();
        await expect(filter).toBeInViewport({ ratio: 1 });
        await fits(page.locator(".library-tool-actions"));
        await page.evaluate(() => {
          document.documentElement.style.removeProperty("font-size");
        });
      }
      await page.locator(".import-button").click();
      const file = {
        name: filename,
        mimeType: "text/markdown",
        buffer: Buffer.from(manuscript),
      };
      await page.locator("#import-files").setInputFiles(file);
      await fits(page.locator(".app-modal"));
      await fits(page.locator(".file-name"));
      await page.locator(".file-review button").click();
      await expect(page.locator(".file-name")).toHaveCount(0);
      await page.locator("#import-files").setInputFiles(file);
      await page
        .getByRole("button", { name: "Import 1 book", exact: true })
        .click();

      const book = page
        .locator(".wall-select")
        .filter({ hasText: filename.slice(0, -3) });
      await book.dblclick();
      await showTools(page);
      const toc = page.getByRole("button", { name: "Contents", exact: true });
      await toc.click();
      const item = page
        .locator(".contents-list button")
        .filter({ hasText: chapter });
      await fits(page.locator(".panel-toc"));
      await fits(item);
      await item.click();
      await page.getByRole("button", { name: "Back to library" }).click();
      await expect(page.locator(".reading-layer")).toHaveCount(0);
      await book.click();
      if (width > 600) {
        const detail = page.locator(".dock-book > div:last-child");
        await expect(detail.locator(".dock-chapter")).toContainText(chapter);
        await fits(detail);
      }
      await page.reload();
      await book.dblclick();
      await showTools(page);
      await toc.click();
      await expect(item).toHaveAttribute("aria-current", "location");
    },
  );
}

test("License text wraps inside the phone dialog", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto("/#settings");
  await page.locator(".mobile-preference button").click();
  await page.getByRole("menuitemradio", { name: "About & updates" }).click();
  await page.getByRole("button", { name: "View licenses" }).click();
  const text = page.locator(".app-modal pre");
  await expect(text).toContainText("MIT");
  await fits(text);
  await fits(page.locator(".app-modal"));
});
