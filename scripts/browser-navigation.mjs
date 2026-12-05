export async function navigate(page, name) {
  await closeSheet(page);
  const back = page.getByRole("link", { name: "中断してホームへ" });
  if (await back.isVisible()) {
    await back.click();
    await page.locator("#subject-tabs").waitFor({ state: "visible" });
  }
  const link = page.getByRole("link", { name, exact: true });
  if (!(await link.isVisible())) {
    const toggle = page.getByRole("button", {
      name: "メニューを開く",
      exact: true,
    });
    if (await toggle.count()) await toggle.click();
  }
  await link.click();
  const menu = page.locator("#app-menu");
  if (await menu.count()) await menu.waitFor({ state: "hidden" });
}

export async function sheet(page, id) {
  if (!(await page.locator("#" + id).isVisible())) {
    await closeSheet(page);
    await page.locator('[data-open-sheet="' + id + '"]').click();
  }
}
export async function closeSheet(page) {
  const done = page.locator("dialog[open] [data-dismiss]");
  if (await done.isVisible()) {
    await done.click();
    await done.waitFor({ state: "hidden" });
  }
}
export async function setKind(page, kind) {
  await page.locator('[data-field="kind"][data-value="' + kind + '"]').click();
}
export async function setDirection(page, direction) {
  if ((await page.locator("input[name=direction]").inputValue()) !== direction)
    await page.locator("#direction-toggle").click();
}
export async function setMode(page, mode) {
  await closeSheet(page);
  if (["card", "choice", "text"].includes(mode)) {
    await page.locator('[data-format="' + mode + '"]').click();
  } else {
    await sheet(page, "options-sheet");
    await page
      .getByRole("combobox", { name: "回答方法", exact: true })
      .selectOption(mode);
    await closeSheet(page);
  }
}
export async function setCount(page, count) {
  await closeSheet(page);
  await page.locator('[data-field="count"][data-value="custom"]').click();
  await page.getByLabel("問題数（空欄は全問）").fill(count);
}
export async function pickItems(page) {
  await sheet(page, "range-sheet");
  await page.locator("#choose-range").click();
}
