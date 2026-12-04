import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { PNG } from "pngjs";
import pixelmatch from "pixelmatch";
import { test, expect } from "./chinese-library";

const longTitle = "沿着海岸线行走的春日田野笔记与沿途植物观察";
const identifier = "ArchitecturalConservationFieldworkPhotographicInventory";
const samples = [
  ["notes.md", "\uFEFF\n# **论语**\n\n## 学而篇\n\n学而时习之。", "论语"],
  ["field.markdown", "# " + longTitle, longTitle],
  ["index.md", identifier + "\n=====\n\nField notes.", identifier],
  ["工作手记.md", "```md\n# 示例标题\n```\n\n# 后续章节", "工作手记"],
];

for (const [width, height] of [
  [1440, 900],
  [390, 844],
]) {
  test("Markdown 文字封面与交互稿 " + width, async ({ page }, info) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: "reduce" });
    const coverStates = [];
    const pictures: PNG[] = [];
    for (const [surface, url] of [
      ["edition", pathToFileURL(resolve("docs/design/v0.1/index.html")).href],
      ["app", "/"],
    ]) {
      await page.goto(url);
      await page.locator(".import-button").click();
      await page.locator("#import-files").setInputFiles(
        samples.map(([name, source]) => ({
          name,
          mimeType: "text/markdown",
          buffer: Buffer.from(source),
        })),
      );
      await page
        .getByRole("button", { name: "导入 4 本", exact: true })
        .click();
      const titles = page.locator(".wall-title");
      await expect(titles).toHaveCount(samples.length);
      expect((await titles.allTextContents()).sort()).toEqual(
        samples.map((s) => s[2]).sort(),
      );
      const card = (title: string) =>
        page.getByRole("button", { name: "选择 " + title, exact: true });
      await card(longTitle).click();
      await page.mouse.move(0, 0);
      await page.evaluate(() => document.fonts.ready);
      const states = [];
      for (const [, , title] of samples) {
        const jacket = card(title).locator(".markdown-cover");
        const label = jacket.locator(".markdown-jacket-title");
        await expect(label).toHaveText(title);
        const state = await label.evaluate((el) => {
          const style = getComputedStyle(el);
          return {
            lines: Math.round(el.clientHeight / parseFloat(style.lineHeight)),
            fits: el.scrollWidth <= el.clientWidth + 1,
            color: getComputedStyle(el.closest(".markdown-cover")!)
              .backgroundColor,
            overflow: el.scrollHeight > el.clientHeight + 1,
          };
        });
        expect(state.fits).toBe(true);
        if (title === longTitle || title === identifier) {
          expect(state.lines).toBe(3);
          expect(state.overflow).toBe(true);
        } else if (title === "论语") expect(state.lines).toBe(1);
        states.push(state);
      }
      expect([...new Set(states.map((x) => x.color))]).toEqual([
        "rgb(255, 255, 255)",
      ]);
      coverStates.push(states);
      await expect(page.locator("#toast-root .toast")).toHaveCount(0, {
        timeout: 12000,
      });
      await page.screenshot({ path: info.outputPath(surface + "-wall.png") });
      pictures.push(
        PNG.sync.read(
          await card(longTitle)
            .locator(".markdown-cover")
            .screenshot({ path: info.outputPath(surface + "-cover.png") }),
        ),
      );
      await page.locator(".view-switch button").nth(1).click();
      await expect(
        page.locator(".list-view .markdown-jacket-title"),
      ).toHaveCount(4);
      for (const jacket of await page
        .locator(".list-view .markdown-cover")
        .all())
        await expect(jacket).toHaveCSS(
          "background-color",
          "rgb(255, 255, 255)",
        );
      if (surface === "app") {
        const originals: string[] = [];
        page.on("request", (r) => {
          if (
            r.method() === "GET" &&
            /\/__test_library__\/[0-9a-f]{64}$/.test(r.url())
          )
            originals.push(r.url());
        });
        await page.reload();
        await page.locator(".view-switch button").first().click();
        await expect(card(longTitle).locator(".markdown-cover")).toHaveCSS(
          "background-color",
          states[1].color,
        );
        expect(originals).toEqual([]);
      }
    }
    expect(coverStates[0]).toEqual(coverStates[1]);
    const [design, app] = pictures;
    expect([app.width, app.height]).toEqual([design.width, design.height]);
    const diff = pixelmatch(
      app.data,
      design.data,
      null,
      app.width,
      app.height,
      { threshold: 0.1 },
    );
    expect(diff / (app.width * app.height)).toBeLessThan(0.01);
  });
}
