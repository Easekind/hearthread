import { zipSync, unzipSync, strToU8 } from "fflate";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { sampleTest as test, expect } from "./chinese-library";
import type { EpubView, Publication } from "../src/reader/foliate";

test("PDF keeps the original bitmap while its neighbor is slow, then commits once", async ({
  page,
}) => {
  await page.addInitScript(() => {
    type Frame = { onZoom: (...args: unknown[]) => Promise<void> };
    type Section = { load(): Promise<Frame> };
    const gate = new Promise<void>((resolve) => {
      window.addEventListener("allow-test-bitmap", () => resolve(), {
        once: true,
      });
    });
    void customElements.whenDefined("foliate-view").then(() => {
      const proto = customElements.get("foliate-view")!.prototype as EpubView;
      const open = proto.open;
      proto.open = function (book: Publication) {
        const pageTwo = book.sections[1] as unknown as Section;
        const load = pageTwo.load.bind(pageTwo);
        pageTwo.load = async () => {
          const frame = await load();
          const draw = frame.onZoom;
          frame.onZoom = async (...args) => {
            document.body.dataset.waitingForBitmap = "true";
            await gate;
            if (document.body.dataset.rejectBitmap)
              throw new Error("Test bitmap failure");
            await draw(...args);
          };
          return frame;
        };
        return open.call(this, book);
      };
    });
  });
  await page.goto("/#read-4");
  const label = page.locator(".page-position");
  await expect(label).toHaveText("第 1 页");
  await page.locator(".reading-layer").focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("body")).toHaveAttribute(
    "data-waiting-for-bitmap",
    "true",
  );
  const held = await page.locator("foliate-view").evaluate(async (node) => {
    const root = (node as EpubView).renderer.shadowRoot!;
    const first = root.querySelector<HTMLIFrameElement>(
      'iframe[data-section-index="0"]',
    )!;
    const canvas = first.contentDocument!.querySelector("canvas");
    for (let i = 0; i < 8; i++) {
      await new Promise(requestAnimationFrame);
      if (
        !canvas?.style.width ||
        !first.checkVisibility({ visibilityProperty: true }) ||
        !first.getBoundingClientRect().width ||
        canvas !== first.contentDocument?.querySelector("canvas")
      )
        return false;
    }
    return true;
  });
  expect(held).toBe(true);
  await expect(label).toHaveText("第 1 页");
  await page.evaluate(() => {
    document.body.dataset.rejectBitmap = "true";
    window.dispatchEvent(new Event("allow-test-bitmap"));
  });
  await expect(page.locator("#toast-root")).toContainText(
    "Test bitmap failure",
  );
  await expect(label).toHaveText("第 1 页");
  await expect(
    page.locator('iframe[data-section-index="0"]:visible'),
  ).toHaveCount(1);
  await page.evaluate(() => {
    delete document.body.dataset.rejectBitmap;
  });
  await page.keyboard.press("ArrowRight");
  await expect(label).toHaveText("第 2 页");
  await expect(page.locator('iframe[data-section-index="1"]')).toHaveCount(1);
});

for (const [format, id] of [
  ["EPUB", "1"],
  ["Markdown", "5"],
  ["PDF", "4"],
]) {
  test(
    format + " follows a drag, rolls it back and resumes the committed page",
    async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto("/#read-" + id);
      const label = page.locator(".page-position");
      await expect(label).toHaveText("第 1 页");
      await expect(page.locator(".reader-loading")).toHaveCount(0);
      const session = await page.context().newCDPSession(page);
      await session.send("Emulation.setTouchEmulationEnabled", {
        enabled: true,
      });
      async function touch(
        type: "touchStart" | "touchMove" | "touchCancel" | "touchEnd",
        x?: number,
      ) {
        await session.send("Input.dispatchTouchEvent", {
          type,
          touchPoints: x === undefined ? [] : [{ x, y: 340 }],
        });
      }
      const moved = () =>
        page.locator("foliate-view").evaluate((el) => {
          const r = (el as EpubView).renderer.shadowRoot!;
          const strip = r.querySelector("[part=container]");
          if (strip) return Math.abs(strip.scrollLeft) > 2;
          const outgoing = r.querySelector("[data-page-turn-view=outgoing]");
          return (
            !!outgoing &&
            Math.abs(new DOMMatrix(getComputedStyle(outgoing).transform).m41) >
              2
          );
        });
      try {
        await touch("touchStart", 260);
        await touch("touchMove", 140);
        await expect.poll(moved).toBe(true);
        await expect(label).toHaveText("第 1 页");
        await touch("touchMove", 260);
        await touch("touchEnd");
        await expect.poll(moved).toBe(false);
        await expect(label).toHaveText("第 1 页");
        await page.locator(".reading-layer").focus();
        await page.keyboard.press("ArrowRight");
        await expect(label).toHaveText("第 2 页");
        await touch("touchStart", 260);
        await touch("touchMove", 120);
        await touch("touchCancel");
        await page.keyboard.press("Escape");
        await expect(page.locator(".reading-layer")).toHaveCount(0);
        await page.locator('[data-focus-book="' + id + '"]').dblclick();
        await expect(label).toHaveText("第 2 页");
      } finally {
        await session.detach();
      }
    },
  );
}

test("mixed writing modes retain a laid-out chapter until the next one is visible", async ({
  page,
}) => {
  const entries = unzipSync(
    await readFile("tests/fixtures/four-chapters.epub"),
  );
  for (let i = 0; i < 4; i++)
    entries["c" + i + ".xhtml"] = strToU8(
      '<html xmlns="http://www.w3.org/1999/xhtml"><head><title>章</title><style>' +
        (i % 2 ? "html,body{writing-mode:vertical-rl}" : "") +
        "</style></head><body><h1>章节 " +
        (i + 1) +
        "</h1><p>翻页时请保持正文可见。</p></body></html>",
    );
  const buffer = Buffer.from(zipSync(entries));
  const id = createHash("sha256").update(buffer).digest("hex");
  await page.goto("/");
  await page
    .getByRole("button", { name: "导入书籍", exact: true })
    .first()
    .click();
  await page.locator("#import-files").setInputFiles({
    name: "mixed.epub",
    mimeType: "application/epub+zip",
    buffer,
  });
  await page.getByRole("button", { name: "导入 1 本", exact: true }).click();
  await page.locator('[data-focus-book="' + id + '"]').dblclick();
  const label = page.locator(".page-position");
  await expect(label).toHaveText("第 1 页");
  await expect(page.locator(".reader-loading")).toHaveCount(0);
  const endSampling = await page
    .locator("foliate-view")
    .evaluateHandle((el) => {
      const root = (el as EpubView).renderer.shadowRoot!;
      let blank = 0,
        frames = 0,
        active = true;
      function sample() {
        const visible = Array.from(root.querySelectorAll("iframe")).some(
          (f) => {
            const rect = f.getBoundingClientRect();
            const doc = f.contentDocument;
            if (
              !doc?.body ||
              !rect.width ||
              !rect.height ||
              !f.checkVisibility({
                opacityProperty: true,
                visibilityProperty: true,
              })
            )
              return false;
            const range = doc.createRange();
            return Array.from(doc.querySelectorAll("h1,p")).some((block) => {
              range.selectNodeContents(block);
              return Array.from(range.getClientRects()).some(
                (ink) =>
                  ink.width > 0 &&
                  ink.height > 0 &&
                  rect.left + ink.right > Math.max(0, rect.left) &&
                  rect.left + ink.left < Math.min(innerWidth, rect.right) &&
                  rect.top + ink.bottom > Math.max(0, rect.top) &&
                  rect.top + ink.top < Math.min(innerHeight, rect.bottom),
              );
            });
          },
        );
        frames++;
        if (!visible) blank++;
        if (active) requestAnimationFrame(sample);
      }
      sample();
      return () => {
        active = false;
        return { blank, frames };
      };
    });
  await page.locator(".reading-layer").focus();
  for (const next of [true, true, false, false, true]) {
    const old = await label.textContent();
    await page.keyboard.press(next ? "ArrowRight" : "ArrowLeft");
    await expect(label).not.toHaveText(old!);
  }
  const result = await endSampling.evaluate((done) => done());
  expect(result.frames).toBeGreaterThan(5);
  expect(result.blank).toBe(0);
  await page.keyboard.press("Escape");
  await page.locator('[data-focus-book="' + id + '"]').dblclick();
  await expect(label).toHaveText("第 2 页");
});
