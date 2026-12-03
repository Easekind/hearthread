import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { test, expect } from "./chinese-library";

for (const width of [1440, 390])
  test.describe("collection picker at " + width, () => {
    const touch = width === 390;
    test.use({
      hasTouch: touch,
    });
    for (const surface of ["design", "app"])
      test(
        surface + " imports, renames, deletes and restores a collection",
        async ({ page }, info) => {
          await page.setViewportSize({ width, height: touch ? 844 : 900 });
          await page.emulateMedia({ reducedMotion: "reduce" });
          await page.goto(
            surface === "design"
              ? pathToFileURL(resolve("docs/design/v0.1/index.html")).href
              : "/",
          );
          const filter = page.getByRole("button", { name: /^按分类筛选/ });
          const option = (name: string) =>
            page.getByRole("menuitemradio", { name, exact: true });
          const more = (name: string) =>
            page.getByRole("menuitem", { name: name + "的更多操作" });
          const create = page.getByRole("menuitem", {
            name: "新建分类",
            exact: true,
          });
          const input = page.getByRole("textbox", { name: "分类名称" });
          const shelf = page.locator(".wall-title");
          await page.locator(".library-empty button").click();
          await page.locator("#import-files").setInputFiles({
            name: "摘录.md",
            mimeType: "text/markdown",
            buffer: Buffer.from("# 摘录\n\n读书笔记。"),
          });
          const destination = page.getByRole("button", { name: /^导入到分类/ });
          await destination.click();
          await create.click();
          await expect(input).toBeFocused();
          await expect(input).toHaveAttribute("autocapitalize", "none");
          await input.fill("取消");
          await input.press("Escape");
          await expect(create).toBeFocused();
          await create.click();
          await input.fill("iOS");
          await input.press("Enter");
          await expect(destination).toHaveText("iOS");
          await expect(page.locator(".file-name")).toHaveText("摘录.md");
          const modal = page.locator(".modal");
          const bounds = await modal.boundingBox();
          if (!touch) await option("iOS").hover();
          await more("iOS").click();
          await page
            .locator(".collection-actions")
            .getByRole("menuitem", { name: "删除" })
            .click();
          await expect(destination).toHaveText("全部分类");
          await expect(page.locator(".file-name")).toHaveText("摘录.md");
          await expect(page.locator(".import-workbench")).not.toContainText(
            "已删除分类",
          );
          const toast = page.locator("#toast-root .toast");
          await expect(toast).toContainText("已删除分类「iOS」");
          expect(await modal.boundingBox()).toEqual(bounds);
          await expect(toast).toHaveCSS("position", "fixed");
          await toast.getByRole("button", { name: "撤销" }).click();
          await expect(destination).toHaveText("iOS");
          await page.getByRole("button", { name: "导入 1 本" }).click();
          await expect(filter).toHaveText("iOS");
          await expect(shelf).toHaveText("摘录");
          await filter.click();
          await create.click();
          await input.fill("iOS");
          await expect(
            page.locator(".collection-editor [type=submit]"),
          ).toBeDisabled();
          await input.fill("空分类");
          await input.press("Enter");
          await expect(filter).toHaveText("空分类");
          if (touch) {
            await expect(more("iOS")).toBeHidden();
            await option("iOS").tap();
            await expect(filter).toHaveText("iOS");
          } else {
            await option("iOS").hover();
          }
          const parent = page.locator(
            ".library-popup:has(.collection-options)",
          );
          const before = await parent.boundingBox();
          await more("iOS").click();
          const actions = page.locator(".collection-actions");
          await expect(actions).toBeVisible();
          expect(await parent.boundingBox()).toEqual(before);
          const anchor = await more("iOS").boundingBox(),
            popup = await actions.boundingBox();
          expect(
            Math.abs(popup!.y - anchor!.y - anchor!.height - 6),
          ).toBeLessThan(2);
          expect(
            Math.abs(popup!.x + popup!.width - anchor!.x - anchor!.width),
          ).toBeLessThan(2);
          await page.screenshot({ path: info.outputPath("actions.png") });
          await actions.getByRole("menuitem", { name: "重命名" }).click();
          await expect(input).toBeFocused();
          await input.fill("iOS 笔记");
          await input.press("Enter");
          await expect(option("iOS 笔记")).toBeVisible();
          if (!touch) await option("iOS 笔记").hover();
          await more("iOS 笔记").click();
          await actions.getByRole("menuitem", { name: "删除" }).click();
          await expect(filter).toHaveText(touch ? "全部分类" : "空分类");
          await page.getByRole("button", { name: "撤销" }).click();
          if (surface === "app") await page.reload();
          await filter.click();
          await option("iOS 笔记").click();
          await expect(shelf).toHaveText("摘录");
        },
      );
  });

test("move a book into an inline-created and renamed destination", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator(".import-button").click();
  await page.locator("#import-files").setInputFiles({
    name: "journal.md",
    mimeType: "text/markdown",
    buffer: Buffer.from("# notes"),
  });
  await page.getByRole("button", { name: "导入 1 本" }).click();
  await page.locator("[data-book-menu]").click();
  await page.getByRole("menuitem", { name: "移动到分类" }).click();
  const target = page.locator("#move-folder");
  await expect(target).toHaveText("全部分类");
  await target.click();
  await page.getByRole("menuitem", { name: "新建分类" }).click();
  const input = page.getByRole("textbox", { name: "分类名称" });
  await input.fill("notes");
  await input.press("Enter");
  const option = page.getByRole("menuitemradio", {
    name: "notes",
    exact: true,
  });
  await expect(option).toBeFocused();
  await option.press("ArrowRight");
  const rename = page.getByRole("menuitem", { name: "重命名" });
  await expect(rename).toBeFocused();
  await expect(
    page.getByRole("menuitem", { name: "删除", exact: true }),
  ).toBeVisible();
  await rename.press("Escape");
  await expect(page.locator(".collection-actions")).toHaveCount(0);
  await expect(page.locator(".collection-row:focus-within")).toHaveCount(1);
  await option.press("ArrowRight");
  await rename.press("Enter");
  await expect(input).toBeFocused();
  await input.fill("reading");
  await input.press("Enter");
  await expect(target).toHaveText("reading");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "移动", exact: true }).click();
  await expect(page.locator(".toast")).toHaveText(
    "已将 1 本书移动到「reading」",
  );
  await page.reload();
  await expect(page.locator("#collection-filter")).toHaveText("全部分类");
  await page.locator("[data-book-menu]").click();
  await expect(page.getByRole("menuitem", { name: /置顶/ })).toHaveCount(0);
  await page.getByRole("menuitem", { name: "移动到分类" }).click();
  await expect(target).toHaveText("reading");
  await target.click();
  await expect(
    page.getByRole("menuitemradio", { name: "reading" }),
  ).toHaveAttribute("aria-checked", "true");
  await page.getByRole("menuitemradio", { name: "reading" }).hover();
  await page.getByRole("menuitem", { name: "reading的更多操作" }).click();
  await page.getByRole("menuitem", { name: "删除", exact: true }).click();
  await expect(target).toHaveText("全部分类");
  await expect(target).toBeFocused();
  const toast = page.locator("#toast-root");
  await expect(toast).toContainText("已删除分类「reading」");
  await toast.getByRole("button", { name: "撤销" }).click();
  await expect(target).toHaveText("reading");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "移动", exact: true })
    .click();
  await page.locator("#collection-filter").click();
  await page.getByRole("menuitemradio", { name: "reading" }).click();
  await expect(page.locator(".wall-title")).toHaveText("journal");
});

test("删除其他分类保留导入目标，删除当前分类后可直接导入", async ({ page }) => {
  await page.goto("/");
  await page.locator(".import-button").click();
  const dialog = page.getByRole("dialog");
  await page.locator("#import-files").setInputFiles({
    name: "queue.md",
    mimeType: "text/markdown",
    buffer: Buffer.from("# queue"),
  });
  const target = page.locator("#import-folder");
  const picker = page.locator(".collection-options");
  await target.click();
  for (const name of ["notes", "later"]) {
    await picker.getByRole("menuitem", { name: "新建分类" }).click();
    const input = page.getByRole("textbox", { name: "分类名称" });
    await input.fill(name);
    await input.press("Enter");
    await expect(target).toHaveText(name);
  }
  for (const [name, expected] of [
    ["notes", "later"],
    ["later", "全部分类"],
  ]) {
    await picker.getByRole("menuitemradio", { name }).hover();
    await picker.getByRole("menuitem", { name: name + "的更多操作" }).click();
    await page.locator(".collection-actions .destructive").click();
    await expect(target).toHaveText(expected);
    await expect(dialog.locator(".file-name")).toHaveText("queue.md");
    await target.click();
  }
  await expect(picker.getByRole("menuitemradio")).toHaveText(["全部分类"]);
  await expect(picker.locator(".collection-more")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await dialog.getByRole("button", { name: "导入 1 本" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator(".wall-title")).toHaveText("queue");
  await page.reload();
  await expect(page.locator(".wall-title")).toHaveText("queue");
  await page.locator("#collection-filter").click();
  await expect(page.getByRole("menuitemradio")).toHaveText(["全部分类"]);
});

test("取消导入后仍可从 toast 撤销分类删除", async ({ page }) => {
  await page.goto("/");
  await page.locator(".import-button").click();
  await page.locator("#import-folder").click();
  await page.getByRole("menuitem", { name: "新建分类" }).click();
  const input = page.getByRole("textbox", { name: "分类名称" });
  await input.fill("笔记");
  await input.press("Enter");
  await page.getByRole("menuitemradio", { name: "笔记" }).hover();
  await page.getByRole("menuitem", { name: "笔记的更多操作" }).click();
  await page.locator(".collection-actions .destructive").click();
  await expect(page.locator("#toast-root")).toContainText("已删除分类「笔记」");
  await page.getByRole("button", { name: "取消", exact: true }).click();
  await page
    .locator("#toast-root")
    .getByRole("button", { name: "撤销" })
    .click();
  await page.locator("#collection-filter").click();
  await expect(page.getByRole("menuitemradio", { name: "笔记" })).toBeVisible();
});

test("桌面选择器按书籍扩展名筛选并保留多选结果", async ({ page }) => {
  await page.goto("/");
  await page.locator(".library-empty button").click();
  const options: unknown[] = [];
  await page.exposeFunction("chooseTestBooks", (value: unknown) => {
    options.push(value);
    return options.length === 1 ? ["/books/A.MD", "/books/B.markdown"] : null;
  });
  await page.evaluate(() => {
    const native = Reflect.get(window, "__TAURI_INTERNALS__");
    Object.assign(window, {
      isTauri: true,
      __TAURI_INTERNALS__: {
        ...native,
        invoke(
          command: string,
          args: { options: unknown; path: string },
          extra?: unknown,
        ) {
          if (command === "plugin:dialog|open")
            return Reflect.get(window, "chooseTestBooks")(args.options);
          if (command === "plugin:path|basename")
            return args.path.split("/").pop();
          if (command === "plugin:fs|read_file")
            return new TextEncoder().encode(args.path).buffer;
          return native.invoke(command, args, extra);
        },
      },
    });
  });
  const choose = page.getByRole("button", { name: /选择书籍文件/ });
  await choose.click();
  const queue = page.getByRole("list", { name: "所选文件" });
  await expect(queue.getByRole("listitem")).toHaveCount(2);
  await choose.click();
  await expect(choose).toBeEnabled();
  expect(options).toHaveLength(2);
  expect(options[0]).toMatchObject({
    multiple: true,
    filters: [{ extensions: ["epub", "pdf", "md", "markdown"] }],
  });
  await page.getByRole("button", { name: "导入 2 本", exact: true }).click();
  await expect(page.locator(".wall-title")).toHaveCount(2);
  expect((await page.locator(".wall-title").allTextContents()).sort()).toEqual([
    "A",
    "B",
  ]);
});
