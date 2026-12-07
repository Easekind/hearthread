import { expect, sampleTest as test } from "./chinese-library";

test("分类操作菜单在鼠标经过相邻分类时保持展开", async ({ page }) => {
  await page.goto("/");
  await page.locator("#collection-filter").click();
  const rows = page.locator(".collection-row");
  const row = rows.first();
  await row.getByRole("menuitemradio").hover();
  await row.locator(".collection-more").click();
  const actions = page.locator(".collection-actions");
  await expect(actions).toBeVisible();
  const rename = actions.getByRole("menuitem", { name: "重命名" });
  const next = await rows.nth(1).boundingBox();
  const popup = await actions.boundingBox();
  const target = await rename.boundingBox();
  await page.mouse.move(popup!.x - 5, next!.y + next!.height / 2, {
    steps: 18,
  });
  await page.mouse.move(
    target!.x + target!.width / 2,
    target!.y + target!.height / 2,
    { steps: 15 },
  );
  await expect(rename).toBeVisible();
  await page.mouse.down();
  await page.mouse.up();
  await expect(page.locator(".collection-editor input")).toBeFocused();
});

test("经过新建分类后仍能返回删除菜单，Esc 和外部点击仍可收起菜单", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator("#collection-filter").click();
  const row = page.locator(".collection-row").last();
  const more = row.locator(".collection-more");
  const actions = page.locator(".collection-actions");
  async function crossFooter() {
    await row.getByRole("menuitemradio").hover();
    await more.click();
    await expect(actions).toBeVisible();
    const footer = await page
      .getByRole("menuitem", { name: "新建分类" })
      .boundingBox();
    await page.mouse.move(footer!.x + 12, footer!.y + footer!.height / 2, {
      steps: 15,
    });
    await expect(actions).toBeVisible();
  }
  await crossFooter();
  await page.keyboard.press("Escape");
  await expect(actions).toHaveCount(0);
  await expect(page.locator(".collection-options")).toBeVisible();
  await crossFooter();
  await page.getByRole("heading", { name: "我的图书" }).click();
  await expect(actions).toHaveCount(0);
  await page.locator("#collection-filter").click();
  const count = await page.locator(".collection-row").count();
  await crossFooter();
  const del = await actions
    .getByRole("menuitem", { name: "删除" })
    .boundingBox();
  await page.mouse.move(del!.x + del!.width / 2, del!.y + del!.height / 2, {
    steps: 15,
  });
  await page.mouse.down();
  await page.mouse.up();
  await expect(page.getByRole("button", { name: "撤销" })).toBeVisible();
  await page.locator("#collection-filter").click();
  await expect(page.locator(".collection-row")).toHaveCount(count - 1);
});
