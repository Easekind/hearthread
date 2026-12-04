import { sampleTest, test, expect } from "./chinese-library";
import { sampleBooks } from "./fixtures/sample-catalog";
import { columnCount } from "./reader-surface";
import { pathToFileURL } from "node:url";
import path from "node:path";
import fs from "node:fs/promises";
import { PNG } from "pngjs";
import pixelmatch from "pixelmatch";
for (const [width, height] of [
  [1440, 900],
  [390, 844],
  [744, 1133],
])
  for (const surface of width === 744
    ? ["spread"]
    : [
        "empty",
        "library",
        "delete-hint",
        "pagination",
        "settings",
        "language",
        "licenses",
        "storage",
        "typography",
        "read-1",
        "spread",
        "toolbar",
        "search",
      ]) {
    const scenario = ["empty", "pagination"].includes(surface)
      ? test
      : sampleTest;
    scenario(surface + " pixels " + width, async ({ page }, info) => {
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.mouse.move(0, 0);
      const images: PNG[] = [];
      let examplePath = "";
      for (const [name, url] of [
        [
          "edition",
          pathToFileURL(path.resolve("docs/design/v0.1/index.html")).href +
            (surface === "empty" ? "" : "?demo"),
        ],
        ["application", "/"],
      ]) {
        const section =
          surface === "typography"
            ? "阅读排版"
            : surface === "language"
              ? "语言"
              : surface === "storage"
                ? "本地存储"
                : surface === "licenses"
                  ? "关于与更新"
                  : "";
        if (surface === "storage" && name === "application") {
          await page.route("**/__test_library__/library_location", (route) =>
            route.fulfill({
              json: { value: { path: examplePath, canOpen: true } },
            }),
          );
        }
        await page.goto(
          url +
            "#" +
            (section
              ? "settings"
              : ["spread", "toolbar", "search"].includes(surface)
                ? "read-1"
                : ["empty", "delete-hint", "pagination"].includes(surface)
                  ? "library"
                  : surface),
        );
        if (surface === "library") {
          if (name === "edition") {
            await page.evaluate(
              "books.find(b=>b.id===1).progress=0.179;render()",
            );
          } else {
            await page.evaluate(async () => {
              const ipc = Reflect.get(window, "__TAURI_INTERNALS__").invoke;
              const [book] = await ipc("select_books", {
                selection: { ids: ["1"] },
              });
              await ipc("commit", {
                batch: {
                  reading: [
                    {
                      id: book.id,
                      expected: book.readingVersion,
                      reading: { ...book, progress: 0.179 },
                    },
                  ],
                },
              });
            });
            await page.reload();
          }
          await expect(
            page.locator('[data-wall-id="1"] .wall-meta'),
          ).toContainText("0.2%");
        }
        if (surface === "pagination") {
          if (name === "edition") {
            await page.evaluate(
              `books=Array.from({length:27},(_,i)=>({...originalBooks[0],id:i+100})); render()`,
            );
          } else {
            await page.evaluate(async (sample) => {
              const books = Array.from({ length: 27 }, (_, i) => ({
                book: { ...sample, folder: "", id: String(i + 100) },
                expected: 0,
              }));
              await Reflect.get(window, "__TAURI_INTERNALS__").invoke(
                "commit",
                { batch: { books } },
              );
            }, sampleBooks[0]);
            await page.reload();
          }
          await page.getByRole("button", { name: "列表", exact: true }).click();
          await page
            .getByRole("button", { name: "下一页", exact: true })
            .click();
          await expect(page.locator(".list-view tbody tr")).toHaveCount(3);
          await page.mouse.move(0, 0);
        }
        if (surface === "delete-hint") {
          await page
            .getByRole("button", { name: "瓦尔登湖（节选） 的更多操作" })
            .click();
          await page
            .getByRole("menuitem", { name: "删除", exact: true })
            .click();
          await expect(page.getByRole("dialog")).toContainText("8 秒内撤销");
          await page.mouse.move(0, 0);
        }
        if (surface === "toolbar" || surface === "search") {
          await page.locator(".reading-layer").focus();
          await page.keyboard.press("Enter");
          await expect(page.locator(".page-position")).toHaveText("第 1 页");
        }
        if (surface === "search") {
          await page.getByRole("button", { name: "书内搜索" }).click();
          await page.getByLabel("搜索本书").fill("pond");
          await expect(page.locator(".search-group").nth(1)).toBeVisible();
          const result = page.locator(".search-hit").first();
          await expect(result).toHaveCSS("white-space", "normal");
          expect(
            await result.evaluate((el) => el.scrollWidth <= el.clientWidth),
          ).toBe(true);
          await page.getByLabel("搜索本书").blur();
          await page.mouse.move(0, 0);
        }
        if (surface === "spread") {
          await page.locator(".reading-layer").focus();
          await page.keyboard.press("Enter");
          await page
            .getByRole("button", { name: "阅读排版", exact: true })
            .click();
          if (width === 390) {
            await expect(
              page.getByRole("group", { name: "页面布局" }),
            ).toHaveCount(0);
          } else {
            await page
              .getByRole("button", { name: "双屏", exact: true })
              .click();
          }
          await page.getByRole("button", { name: "关闭阅读排版" }).click();
          await page.locator(".reading-layer").focus();
          await page.keyboard.press("Enter");
          await expect
            .poll(() => columnCount(page))
            .toBe(width === 390 ? 1 : 2);
          await page.mouse.move(0, 0);
        }
        if (section) {
          if (width === 390) {
            await page.getByRole("button", { name: /设置分类/ }).click();
            await page.getByRole("menuitemradio", { name: section }).click();
          } else {
            await page
              .getByRole("button", { name: section, exact: true })
              .click();
          }
        }
        if (surface === "licenses") {
          const trigger = page.getByRole("button", { name: "查看许可" });
          const dialog = page.getByRole("dialog", { name: "开源许可" });
          const body = dialog.locator(".dialog-content");
          if (name === "application") {
            let release!: () => void;
            const held = new Promise<void>((resolve) => {
              release = resolve;
            });
            await page.route("**/licenses/runtime.txt", async (route) => {
              await held;
              await route.continue();
            });
            await trigger.click();
            try {
              await expect(dialog.getByRole("status")).toBeVisible();
              const opening = await dialog.boundingBox();
              release();
              await expect(body).toContainText("MIT License");
              expect(await dialog.boundingBox()).toEqual(opening);
            } finally {
              release();
            }
          } else {
            await trigger.click();
          }
          await expect(dialog).toHaveCSS(
            "width",
            width === 1440 ? "800px" : "362px",
          );
          const header = dialog.getByRole("heading");
          const headerBox = await header.boundingBox();
          await body.evaluate((el) => {
            el.scrollTop = el.scrollHeight;
          });
          expect(await body.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
          expect(await header.boundingBox()).toEqual(headerBox);
          await dialog.getByRole("button", { name: /关闭/ }).click();
          await expect(dialog).toHaveCount(0);
          await trigger.click();
          await expect(body).toContainText("MIT License");
          expect(await body.evaluate((el) => el.scrollTop)).toBe(0);
          await page.mouse.move(0, 0);
        }
        if (surface === "storage") {
          const path = page.locator(".library-path");
          await expect(path).not.toBeEmpty();
          if (name === "edition") examplePath = (await path.textContent())!;
          else await expect(path).toHaveText(examplePath);
          await page.evaluate(() => document.fonts.ready);
          const lines = await path.evaluate((el) => {
            const range = document.createRange();
            const rows = new Map<number, string>();
            for (const part of el.children) {
              range.selectNodeContents(part);
              const rects = range.getClientRects();
              if (rects.length !== 1)
                throw Error("Split directory name: " + part.textContent);
              const top = rects[0].top;
              rows.set(top, (rows.get(top) ?? "") + part.textContent);
            }
            return {
              width: el.getBoundingClientRect().width,
              rows: [...rows.values()],
            };
          });
          if (width === 1440) expect(lines.width).toBe(330);
          else expect(lines.width).toBeLessThan(330);
          expect(lines.rows.length).toBeGreaterThan(1);
          expect(lines.rows.join("")).toBe(examplePath);
          expect(
            lines.rows.slice(0, -1).every((line) => line.endsWith("/")),
          ).toBe(true);
        }
        const target =
          surface === "pagination"
            ? ".library-pagination"
            : surface === "typography"
              ? ".type-specimen"
              : ["settings", "language", "storage", "licenses"].includes(
                    surface,
                  )
                ? ".preferences"
                : surface === "empty"
                  ? ".library-empty"
                  : surface === "library"
                    ? ".wall-select"
                    : surface === "delete-hint"
                      ? ".library-dialog"
                      : "foliate-paginator iframe";
        await expect(page.locator(target).first()).toBeVisible();
        await page.waitForLoadState("networkidle");
        await page.evaluate(async () => {
          await document.fonts.ready;
          await new Promise(requestAnimationFrame);
          await new Promise(requestAnimationFrame);
        });
        const capture =
          surface === "pagination"
            ? page.locator(".library-pagination")
            : surface === "typography"
              ? page.locator(".type-specimen")
              : surface === "storage"
                ? page.locator(".pref-group").first()
                : surface === "search"
                  ? page.locator(".panel-search")
                  : surface === "toolbar"
                    ? page.locator(".room-dock")
                    : surface === "licenses"
                      ? page.locator(".license-dialog")
                      : surface === "language"
                        ? page.locator(".pref-group")
                        : surface === "delete-hint"
                          ? page.locator(".dialog-note")
                          : page;
        const buffer = await capture.screenshot({
          path: info.outputPath(name + ".png"),
          animations: "disabled",
        });
        images.push(PNG.sync.read(buffer));
      }
      const { width: w, height: h } = images[0];
      const diff = new PNG({ width: w, height: h }),
        changed = pixelmatch(images[0].data, images[1].data, diff.data, w, h, {
          threshold: 0.08,
        });
      await fs.writeFile(
        info.outputPath("difference.png"),
        PNG.sync.write(diff),
      );
      await info.attach("changed-pixels", {
        body: String(changed),
        contentType: "text/plain",
      });
      expect(changed, "perceptible pixel differences").toBe(0);
    });
  }
