export async function navigate(page, name) {
  await closeSheet(page);
  const back = page.getByRole("link", { name: "中断してホームへ" });
  if (await back.isVisible()) {
    await back.click();
    await page.locator("#subject-tabs").waitFor({ state: "visible" });
  }
  // These regression journeys exercise the subject tools retained in the menu.
  // workspace.spec exercises the five cross-subject tabs.
  const pages = { "ホーム":"home","学習":"setup","データ":"data","設定":"settings","記録":"progress","単語の復習10問":"daily" };
  if (page.url().includes("#hub/")) {
    const subject = await page.evaluate(() => localStorage.getItem("duo-last-subject-home") || "#home");
    await page.evaluate(hash => {location.hash=hash;}, subject);
    await page.locator("#subject-switch").waitFor({state:"visible"});
  }
  let link;
  if(name==="検索" && await page.locator("#header-search").isVisible()) link=page.locator("#header-search");
  else {
    await page.locator("#menu-toggle").click();
    const menu=page.locator("#app-menu");
    link=pages[name] ? menu.locator('[data-study-page="'+pages[name]+'"]:visible, [data-subject-page="'+pages[name]+'"]:visible') : menu.getByRole("link",{name,exact:true});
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
