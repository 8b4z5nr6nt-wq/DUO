import { test, expect } from "@playwright/test";
import { navigate, sheet, closeSheet, setCount } from "../scripts/browser-navigation.mjs";

for (const subject of ["英語", "地理"]) {
  test(`${subject}の下書きを設定から再開し、評価の変更を履歴に反映する`, async ({
    page,
  }) => {
    const geography = subject === "地理";
    await page.goto(geography ? "/#subject/geography/data" : "/#data");
    if (geography) {
      const fixture = {
        format: "geography-cards",
        version: 1,
        cards: [
          {
            number: 1,
            section: 1,
            kind: "term",
            question: "問題A",
            answer: "答えA",
          },
          {
            number: 2,
            section: 1,
            kind: "term",
            question: "問題B",
            answer: "答えB",
          },
        ],
      };
      await page.locator("#import-text").fill(JSON.stringify(fixture));
      await page.locator("#preview-import").click();
      await page.locator("#apply-import").click();
      await expect(
        page.getByText("2 件登録済み", { exact: true }),
      ).toBeVisible();
    } else {
      await page
        .getByRole("button", { name: "開発用の架空データを追加" })
        .click();
      await expect(
        page.getByText("4 件登録済み", { exact: true }),
      ).toBeVisible();
    }
    await navigate(page, "学習");
    await setCount(page, "2");
    await sheet(page,"options-sheet");
    await page.getByLabel("時間制限を使う").uncheck();
    await closeSheet(page);
    await page.getByRole("button", { name: "学習を開始" }).click();

    await page.locator("#answer").fill("自分の言葉で書いた答え");
    await navigate(page, "学習");
    await page.getByRole("link", { name: "途中の学習を再開" }).click();
    await expect(page.locator("#answer")).toBeEnabled();
    await expect(page.locator("#answer")).toHaveValue("自分の言葉で書いた答え");

    await page.getByRole("button", { name: "回答を確認" }).click();
    await page.getByText("自己採点・再挑戦", { exact: true }).click();
    await page.locator("#correctness").selectOption("correct");
    await page.locator("#auto-next").click();
    await expect(page.locator(".learning")).toContainText("2 / 2 問");
    await navigate(page, "学習");
    await page
      .getByRole("button", { name: "今の学習を終了して新しく開始" })
      .click();
    await expect(page.locator(".learning")).toContainText("1 / 2 問");
    await page
      .getByRole("button", { name: "ここで終了して結果を見る" })
      .click();
    await navigate(page, "記録");
    await expect(
      page.locator(".card").filter({ hasText: "1 回答" }),
    ).toContainText("正解");
    await expect(page.getByText(/1 回答 · 途中/)).toHaveCount(0);
    await expect(
      page.getByRole("img", { name: "正解 1", exact: true }),
    ).toBeVisible();
  });
}
