import { navigate, sheet, closeSheet, setCount } from "../scripts/browser-navigation.mjs";
import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
test("教材JSONをファイルで登録・更新し関連語を検索、履歴を保持する", async ({
  page,
}) => {
  await page.goto("/#data");
  const raw = JSON.parse(
    readFileSync(
      new URL("../examples/materials-fictional.json", import.meta.url),
    ),
  );
  const upload = async () => {
    await page.locator("#import-file").setInputFiles({
      name: "fictional.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(raw)),
    });
    await page
      .getByRole("button", { name: "取り込み前に確認", exact: true })
      .click();
    await page
      .getByRole("button", { name: "この内容を登録", exact: true })
      .click();
    await expect(
      page.getByRole("button", { name: "この内容を登録", exact: true }),
    ).toHaveCount(0);
  };
  await upload();
  await expect(page.getByText("2 件登録済み")).toBeVisible();
  await navigate(page, "検索");
  await page.getByRole("button", { name: "例文を表示中・単語に切り替え", exact: true }).click();
  await page.getByLabel("番号・英語・日本語").fill("moon painter");
  await expect(page.locator("#list")).toContainText("paint");
  await page.goto("/#detail/word/1");
  await expect(page.locator("main")).toContainText("月の絵描き");
  await page.goto("/#setup");
  await sheet(page,"options-sheet");
  await page.getByLabel("時間制限を使う").uncheck();
  await page.getByLabel("ヒントを使う").uncheck();
  await setCount(page, "1");
  await closeSheet(page);
  await page.getByRole("button", { name: "学習を開始", exact: true }).click();
  await page.getByRole("button", { name: "スキップ", exact: true }).click();
  await expect(page.getByRole("heading", { name: "学習結果" })).toBeVisible();
  await page.goto("/#data");
  await page.locator("#import-mode").selectOption("update");
  raw.sections[0].sentences[0].words[0].ja = "色を塗る";
  await upload();
  await expect(page.getByText("2 件登録済み")).toBeVisible();
  await page.goto("/#result");
  await expect(
    page.getByRole("img", { name: "スキップ 1", exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("img", { name: "スキップ 1", exact: true }),
  ).toBeVisible();
});
