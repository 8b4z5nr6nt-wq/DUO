import { test, expect } from "@playwright/test";
import { closeSheet, sheet } from "../scripts/browser-navigation.mjs";

async function seed(page) {
  await page.goto("/#data");
  await page.getByRole("button", { name: "開発用の架空データを追加" }).click();
  await expect(page.getByText("4 件登録済み", { exact: true })).toBeVisible();
}

test("ホームから一度で開始し、閉じたタブの下書き・問題順を復元して間違いだけを再挑戦する", async ({
  page,
  context,
}) => {
  await seed(page);
  await page.goto("/#home");
  await page.locator("#quick-start").click();
  const prompt = await page.locator(".prompt").innerText();
  await page.locator("#answer").fill("draft");
  await page.close();
  const restored = await context.newPage();
  await restored.goto("/#home");
  await restored.locator("#resume-study").click();
  await expect(restored.locator(".prompt")).toHaveText(prompt);
  await expect(restored.locator("#answer")).toHaveValue("draft");
  await expect(restored.locator("#subject-tabs")).toBeHidden();
  await restored.locator("#skip").click();
  await expect(restored.locator(".study-position")).toContainText("2 / 2");
  await restored.reload();
  await expect(restored.locator(".study-position")).toContainText("2 / 2");
  await restored.locator("#pause").click();
  await restored.locator("#finish").click();
  await restored.locator("#retry-missed").click();
  await expect(restored.locator(".prompt")).toHaveText(prompt);
  await expect(restored.locator(".study-position")).toContainText("1 / 1");
});

test("方向だけを反転し、範囲シートを戻る操作で閉じても入力を保持する", async ({
  page,
}) => {
  await seed(page);
  await page.goto("/#setup");
  const direction = page.locator("#direction-toggle");
  await expect(direction).toHaveText("英→日");
  await direction.click();
  await expect(direction).toHaveText("英←日");
  await page.locator('[data-format="card"]').click();
  await expect(page.locator('[data-format="card"]')).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await sheet(page, "range-sheet");
  await page.getByLabel("例文番号", { exact: true }).fill("2");
  await page.goBack();
  await expect(page.locator("#range-sheet")).toBeHidden();
  await expect(page.locator("#range-summary")).toHaveText("例文 2");
  await expect(page.locator("#target-count")).toContainText("対象 1 問");
  await page.goto("/#home");
  await page.locator("#quick-start").click();
  await expect(page.locator(".learning h1")).toHaveText("カード学習");
  await expect(page.locator(".study-position")).toContainText("例文 2");
});

test("例文から文中の語形と訳、対応する単語を開き、元の例文へ戻る", async ({
  page,
}) => {
  await page.goto("/#data");
  const raw = {
    format: "duo-materials",
    version: 1,
    sections: [
      {
        number: 1,
        sentences: [
          {
            number: 1,
            en: "It glowed.",
            ja: "それは光った。",
            words: [
              {
                number: 3,
                en: "glow",
                ja: "光る",
                sentenceForm: "glowed",
                sentenceTranslation: "光った",
              },
            ],
          },
          { number: 2, en: "It moved.", ja: "動いた。" },
        ],
      },
    ],
  };
  await page.locator("#import-text").fill(JSON.stringify(raw));
  await page.locator("#preview-import").click();
  await page.locator("#apply-import").click();
  await expect(page.getByText("3 件登録済み", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "検索", exact: true }).click();
  await page.locator('#list a[href="#detail/sentence/1"]').click();
  const word = page.locator(".sentence-vocabulary a");
  await expect(word).toContainText("glowed");
  await expect(word).toContainText("光った");
  await word.click();
  await expect(page.locator("h1")).toHaveText("単語 3");
  await page.locator(".detail-back").click();
  await expect(page.locator("h1")).toHaveText("例文 1");
  await page.locator("#detail-next").click();
  await expect(page.locator(".sentence-vocabulary")).toContainText(
    "まだ登録されていません",
  );
});

test("縦画面で主要設定に届き、小画面の文字拡大時も開始とシートを操作できる", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seed(page);
  await page.goto("/#setup");
  const basic = page.locator(".setup-basic");
  expect(
    await basic.evaluate((e) => e.scrollHeight <= e.clientHeight + 1),
  ).toBe(true);
  await page.setViewportSize({ width: 320, height: 568 });
  await page.addStyleTag({
    content: "html {font-size:150%} #setup-form button {font-size:1rem}",
  });
  await sheet(page, "options-sheet");
  await page.getByLabel("時間制限を使う").uncheck();
  await closeSheet(page);
  await expect(page.locator(".study-startbar .primary")).toBeInViewport();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.locator(".study-startbar .primary").click();
  await expect(page.locator(".learning")).toBeVisible();
});
