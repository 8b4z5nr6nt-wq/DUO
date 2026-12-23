import { navigate, sheet, closeSheet, setKind, setMode, setDirection, setCount } from "../scripts/browser-navigation.mjs";
import { test, expect } from "@playwright/test";
async function seed(page) {
  await page.goto("/#data");
  await page.getByRole("button", { name: "開発用の架空データを追加" }).click();
  await expect(page.getByText("4 件登録済み")).toBeVisible();
  await page.evaluate(async () => {
    const db = await new Promise((resolve) => {
      const r = indexedDB.open("duo-personal", 1);
      r.onsuccess = () => resolve(r.result);
    });
    await new Promise((resolve) => {
      const tx = db.transaction("state", "readwrite"),
        store = tx.objectStore("state"),
        r = store.get("current");
      r.onsuccess = () => {
        const s = r.result;
        const base = s.items.find((x) => x.kind === "word");
        s.items.push(
          ...[101, 102, 103].map((n) => ({
            ...base,
            number: n,
            en: `test word ${n}`,
            ja: `試験単語${n}`,
          })),
        );
        store.put(s, "current");
      };
      tx.oncomplete = resolve;
    });
    db.close();
  });
  await page.reload();
  await navigate(page, "学習");
  await setKind(page, "word");
  await setDirection(page, "ja-en");
  await setCount(page, "1");
  await sheet(page,"options-sheet");
  await page.getByLabel("時間制限を使う").uncheck();
  await page.getByLabel("ヒントを使う").uncheck();
}
test("スクリブル変換文字の自動評価と再読み込み後の設定・履歴保持、設定だけ初期化", async ({
  page,
}) => {
  await seed(page);
  await setMode(page, "scribble");
  await closeSheet(page);
  await page.getByRole("button", { name: "学習を開始", exact: true }).click();
  await expect(page.locator(".scribble-help")).toBeVisible();
  await page.getByLabel("あなたの回答").fill("moon garden");
  await page.getByRole("button", { name: "回答を確認", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "一致率 100% · 正解" }),
  ).toBeVisible();
  await page.locator("#auto-next").click();
  await expect(page.getByRole("heading", { name: "学習結果" })).toBeVisible();
  await page.goto("/#setup");
  await page.reload();
  await expect(
    page.locator("select[name=answerMode]"),
  ).toHaveValue("scribble");
  await expect(
    page.locator("input[name=kind]"),
  ).toHaveValue("word");
  const before = await snapshot(page);
  await sheet(page,"options-sheet");
  await page.getByText("設定のリセット", { exact: true }).click();
  await page
    .getByRole("button", { name: "学習設定を初期化", exact: true })
    .click();
  await expect(
    page.locator("select[name=answerMode]"),
  ).toHaveValue("text");
  expect(await snapshot(page)).toEqual(before);
  await page.reload();
  await expect(
    page.locator("select[name=answerMode]"),
  ).toHaveValue("text");
  expect(
    await page.locator("body").evaluate((el) => el.scrollWidth <= innerWidth),
  ).toBeTruthy();
});
async function snapshot(page) {
  return page.evaluate(async () => {
    const db = await new Promise((resolve) => {
      const r = indexedDB.open("duo-personal", 1);
      r.onsuccess = () => resolve(r.result);
    });
    const s = await new Promise((resolve) => {
      const r = db.transaction("state").objectStore("state").get("current");
      r.onsuccess = () => resolve(r.result);
    });
    db.close();
    return { items: s.items, sessions: s.sessions, records: s.records };
  });
}
test("4択は4つの登録済み候補で自動採点し、カードは自己評価で履歴保存", async ({
  page,
}) => {
  await seed(page);
  await setMode(page, "choice");
  await closeSheet(page);
  await page.getByRole("button", { name: "学習を開始", exact: true }).click();
  await expect(page.locator("[data-choice]")).toHaveCount(4);
  await page.getByRole("button", { name: "moon garden", exact: true }).click();
  await expect(
    page.getByText("正解！"),
  ).toBeVisible();
  await page.locator("#auto-next").click();
  await expect(page.getByRole("heading", { name: "学習結果", exact: true })).toBeVisible();
  await navigate(page, "学習");
  await setMode(page, "card");
  await closeSheet(page);
  await page.getByRole("button", { name: "学習を開始", exact: true }).click();
  await expect(page.locator(".learning-card")).not.toContainText("moon garden");
  await page
    .getByRole("button", { name: "カードをめくる", exact: true })
    .click();
  await expect(page.locator(".learning-card")).toContainText("moon garden");
  await page.getByRole("button", { name: "微妙", exact: true }).click();
  const s = await snapshot(page);
  expect(s.sessions.flatMap((x) => x.attempts).map((x) => x.rating)).toEqual([
    2, 1,
  ]);
});

test("4択の正解ごとにレベルが上がり、5で止まり、再読込後の一覧にも残る", async ({
  page,
}) => {
  test.setTimeout(60000);
  await seed(page);
  await setMode(page, "choice");
  await closeSheet(page);
  await page.getByRole("button", { name: "学習を開始", exact: true }).click();
  for (let i = 1; i <= 6; i++) {
    await expect(page.locator(".study-position")).toContainText(
      i === 1 ? "未学習" : "Lv." + (i - 1),
    );
    await page
      .getByRole("button", { name: "moon garden", exact: true })
      .click();
    const next = page.locator("#auto-next");
    await expect(next).toHaveText(
      i <= 5 ? "Lv." + i + " に上げて次へ" : "記録して次へ",
    );
    await next.click();
    await expect(page.locator(".result-recall")).toContainText(
      "Lv." + Math.min(5, i),
    );
    if (i < 6) await page.locator("#repeat-session").click();
  }
  await page.goto("/#hub/catalog/en");
  await page.reload();
  await page.locator("#catalog-state").selectOption("done");
  await expect(page.locator(".catalog-item")).toHaveCount(1);
  await page.locator(".catalog-item").click();
  await expect(page.locator(".mastery-detail")).toContainText("Lv.5");
  await expect(page.locator(".mastery-detail")).toContainText("100%（6/6）");
});
