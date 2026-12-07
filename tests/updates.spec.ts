import { expect, sampleTest, test, type Page } from "./chinese-library";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const update = {
  rid: 1,
  currentVersion: "0.1.0",
  version: "0.2.0",
  body: "本次更新\n• 启动时提示新版本。\n• 安装前显示下载进度。",
  rawJson: {},
};

async function desktop(page: Page) {
  await page.addInitScript(() => Object.assign(window, { isTauri: true }));
  for (const [cmd, value] of [
    ["version", "0.1.0"],
    ["bundle_type", "app"],
  ]) {
    await page.route("**/__test_library__/plugin:app%7C" + cmd, (route) =>
      route.fulfill({ json: { value } }),
    );
  }
}

for (const width of [1440, 390]) {
  test(
    "startup update banner follows the design at " + width,
    async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(
        pathToFileURL(resolve("docs/design/v0.1/index.html")).href +
          "?update=available",
      );
      const banner = page.locator(".update-banner");
      const geometry = await banner.boundingBox();
      expect(geometry).not.toBeNull();
      await desktop(page);
      let checks = 0;
      await page.route(
        "**/__test_library__/plugin:updater%7Ccheck",
        (route) => {
          checks++;
          return route.fulfill({ json: { value: update } });
        },
      );
      await page.goto("/");
      await expect(banner).toContainText("hearthread 0.2.0 可用");
      expect(await banner.boundingBox()).toEqual(geometry);
      await page.getByRole("button", { name: "稍后" }).click();
      await expect(banner).toHaveCount(0);
      await page.goto("#settings");
      if (width === 390) {
        await page.getByRole("button", { name: /设置分类/ }).click();
        await page.getByRole("menuitemradio", { name: "关于与更新" }).click();
      } else {
        await page.getByRole("button", { name: "关于与更新" }).click();
      }
      await expect(page.locator(".update-notes")).toHaveText(update.body, {
        useInnerText: true,
      });
      await expect(
        page.getByRole("button", { name: "下载更新" }),
      ).toBeVisible();
      expect(checks).toBe(1);
    },
  );
  test(
    "long release notes keep the update action on screen at " + width,
    async ({ page }, info) => {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
      await desktop(page);
      const section =
        "## EPUB 阅读\n\n- 调整字号后，重新打开书籍可以继续阅读。\n- 从目录跳转后保留阅读位置。";
      const body = [
        section,
        ...Array<string>(9).fill(section.replace("EPUB 阅读", "阅读记录")),
        "校验值：" + "083d2aef".repeat(8),
        "本次说明结束。",
      ].join("\n\n");
      await page.route("**/__test_library__/plugin:updater%7Ccheck", (route) =>
        route.fulfill({ json: { value: { ...update, body } } }),
      );
      await page.goto("/");
      await page.getByRole("button", { name: "查看更新" }).click();
      const notes = page.locator(".update-notes");
      const action = page.getByRole("button", { name: "下载更新" });
      await expect(
        notes.getByRole("heading", { name: "EPUB 阅读" }),
      ).toBeInViewport();
      await expect(action).toBeInViewport({ ratio: 1 });
      const bounds = await notes.boundingBox();
      expect(bounds!.y).toBeGreaterThanOrEqual(
        (await action.boundingBox())!.y + (await action.boundingBox())!.height,
      );
      expect(
        await notes.evaluate(
          (el) =>
            el.clientWidth >= el.scrollWidth &&
            el.clientWidth === el.previousElementSibling?.clientWidth,
        ),
      ).toBe(true);
      await page.screenshot({
        path: info.outputPath("release-notes.png"),
        animations: "disabled",
      });
      const last = notes.getByText("本次说明结束。");
      await last.scrollIntoViewIfNeeded();
      await expect(last).toBeInViewport({ ratio: 1 });
    },
  );
}

test("download hover retains readable text in every library theme", async ({
  page,
}) => {
  await desktop(page);
  await page.route("**/__test_library__/plugin:updater%7Ccheck", (route) =>
    route.fulfill({ json: { value: update } }),
  );
  await page.goto("/");
  await page.getByRole("button", { name: "查看更新" }).click();
  const download = page.getByRole("button", { name: "下载更新" });
  for (const theme of ["素白", "暖纸", "墨夜"]) {
    await page.getByRole("button", { name: "外观", exact: true }).click();
    await page.locator(".paper-choice").filter({ hasText: theme }).click();
    await page.getByRole("button", { name: "关于与更新" }).click();
    const idle = await download.evaluate(
      (el) => getComputedStyle(el).backgroundColor,
    );
    await download.hover();
    await expect(download).not.toHaveCSS("background-color", idle);
    const contrast = await download.evaluate((el) => {
      const style = getComputedStyle(el);
      const ctx = document.createElement("canvas").getContext("2d")!;
      function luminance(color: string) {
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, 1, 1);
        const [r, g, b] = Array.from(
          ctx.getImageData(0, 0, 1, 1).data,
          (byte) => {
            const value = byte / 255;
            return value <= 0.04045
              ? value / 12.92
              : ((value + 0.055) / 1.055) ** 2.4;
          },
        );
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      }
      const fg = luminance(style.color),
        bg = luminance(style.backgroundColor);
      return (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05);
    });
    expect(contrast).toBeGreaterThanOrEqual(4.5);
    await page.mouse.move(1, 1);
    await expect(download).toHaveCSS("background-color", idle);
  }
});

sampleTest(
  "update arriving during reading waits for the library",
  async ({ page }) => {
    await desktop(page);
    let resume!: () => void;
    const gate = new Promise<void>((resolve) => {
      resume = resolve;
    });
    await page.route(
      "**/__test_library__/plugin:updater%7Ccheck",
      async (route) => {
        await gate;
        await route.fulfill({ json: { value: update } });
      },
    );
    await page.goto("/#read-1");
    await expect(page.locator(".reading-layer")).toBeVisible();
    resume();
    await expect(page.locator(".update-banner")).toHaveCount(0);
    await page.goto("#library");
    await page.getByRole("button", { name: "查看更新" }).click();
    await expect(page.locator(".update-notes")).toHaveText(update.body, {
      useInnerText: true,
    });
  },
);

test("failed startup check allows retry and distinguishes current version", async ({
  page,
}) => {
  await desktop(page);
  let checks = 0;
  await page.route("**/__test_library__/plugin:updater%7Ccheck", (route) =>
    route.fulfill({
      json: ++checks === 1 ? { error: "offline" } : { value: null },
    }),
  );
  await page.goto("/#settings-updates");
  await expect(page.getByText("无法检查更新")).toBeVisible();
  await page.getByRole("button", { name: "重试" }).click();
  await expect(page.getByText("已是最新版")).toBeVisible();
  await expect(page.locator(".update-banner")).toHaveCount(0);
  expect(checks).toBe(2);
});

test("download retry and install require separate reader actions", async ({
  page,
}) => {
  await desktop(page);
  await page.route("**/__test_library__/plugin:updater%7Ccheck", (route) =>
    route.fulfill({ json: { value: update } }),
  );
  let downloads = 0,
    installs = 0,
    restarts = 0;
  await page.route("**/__test_library__/plugin:updater%7Cdownload", (route) =>
    route.fulfill({
      json: ++downloads === 1 ? { error: "invalid signature" } : { value: 2 },
    }),
  );
  await page.route("**/__test_library__/plugin:updater%7Cinstall", (route) => {
    installs++;
    return route.fulfill({ json: { value: null } });
  });
  await page.route("**/__test_library__/plugin:process%7Crestart", (route) => {
    restarts++;
    return route.fulfill({ json: { value: null } });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "查看更新" }).click();
  // Rust streams progress on an IPC channel. This scenario mocks the command result.
  await page.evaluate(() => {
    Reflect.get(window, "__TAURI_INTERNALS__").transformCallback = () => 1;
  });
  const download = page.getByRole("button", { name: "下载更新" });
  expect(downloads).toBe(0);
  await download.click();
  await expect(page.getByText("下载或签名验证失败")).toBeVisible();
  await expect(page.getByRole("button", { name: "安装并重启" })).toHaveCount(0);
  await download.click();
  const install = page.getByRole("button", { name: "安装并重启" });
  await expect(install).toBeVisible();
  expect(installs).toBe(0);
  await install.click();
  await expect.poll(() => restarts).toBe(1);
  expect(installs).toBe(1);
});
