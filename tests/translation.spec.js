import { test, expect } from "@playwright/test";
import { questionsFor } from "../src/translation-questions.js";

const date = "2026-12-27";
const deck = questionsFor(date);
const choice = (page, i) => page.locator('[data-ten-choice="' + i + '"]');

test("今日の10問は途中で再開でき、完了後は結果と専用履歴のみ表示する", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date(date + "T03:15:00Z"));
  await page.goto("/#hub/home");
  const launch = page.locator(".ten-launch");
  await expect(launch).toContainText("0 / 10");
  await expect(page.locator(".goal-pair .ws-total")).toContainText("0 / 100");
  await launch.click();
  const heading = page.locator(".ten-question h2");
  await expect(heading).toHaveText(deck[0].english);
  await expect(page.locator(".ten-choices button")).toHaveCount(4);
  await expect(page.locator(".ten-notes")).toHaveCount(0);
  await expect(heading.locator(".ten-target")).toHaveCount(2);
  const wrong = deck[0].readings.findIndex((pair) =>
    pair.every((w, i) => w !== deck[0].readings[deck[0].correct][i]),
  );
  await page.keyboard.press(String(wrong + 1));
  await expect(choice(page, wrong)).toHaveClass("miss");
  await expect(page.locator(".ten-errors del")).toHaveText(
    deck[0].readings[wrong],
  );
  await expect(page.locator(".ten-errors strong")).toHaveText(
    deck[0].readings[deck[0].correct],
  );
  await expect(choice(page, deck[0].correct)).toHaveClass("hit");
  await expect(page.locator(".ten-choices button:disabled")).toHaveCount(4);
  await expect(heading.locator("mark").first()).toHaveText(
    deck[0].words[0].form,
  );
  await expect(page.locator(".ten-notes")).toContainText(deck[0].grammar);
  await page.reload();
  for (let i = 1; i < 10; i++) {
    const q = deck[i];
    await expect(heading).toHaveText(q.english);
    await choice(page, q.correct).click();
    await expect(choice(page, q.correct)).toHaveClass("hit");
    await expect(page.locator(".ten-ref").first()).toContainText(
      "No." + q.words[0].number,
    );
    await page.locator("#ten-next").click();
  }
  await expect(page.locator(".ten-score")).toHaveText("9 / 10 問正解");
  await expect(page.locator(".ten-review")).toHaveCount(10);
  await page.locator("#ten-mistakes").check();
  await expect(page.locator(".ten-review:visible")).toHaveCount(1);
  await page.locator(".ten-review:visible summary").click();
  await expect(page.locator(".ten-review[open] .ten-errors del")).toHaveText(
    deck[0].readings[wrong],
  );
  await expect(page.locator(".ten-wrong")).toContainText(
    deck[0].choices[wrong],
  );
  await expect(page.locator(".ten-review[open] .ten-right")).toContainText(
    deck[0].choices[deck[0].correct],
  );
  await page.locator(".ten-home").click();
  await expect(launch).toContainText("結果を見る");
  await expect(page.locator(".ws-total")).toContainText("0 / 100");
  await launch.click();
  await page.reload();
  await expect(page.locator(".ten-score")).toHaveText("9 / 10 問正解");
  await expect(page.locator(".ten-choices")).toHaveCount(0);
  await page.locator("#subject-tabs [data-tab=progress]").click();
  await page.locator('.ws-history [href="#hub/tenlog"]').click();
  await expect(page.locator(".ten-day")).toContainText("9 / 10 問正解");
  await page.locator(".ten-day").click();
  await expect(page.locator(".ten-review")).toHaveCount(10);
  await expect(page.locator(".ten-review summary").first()).toContainText(
    deck[0].english,
  );
  expect(
    await page
      .locator("#app")
      .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  ).toBeTruthy();
});

test("表示中に日本時間6時を迎えると新しい問題に更新し、前日の履歴を保持する", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.clock.install({ time: new Date(date + "T20:58:00Z") });
  await page.clock.pauseAt(new Date(date + "T20:59:55Z"));
  await page.goto("/#hub/ten");
  await expect(page.locator(".ten-question h2")).toHaveText(deck[0].english);
  await choice(page, deck[0].correct).click();
  await expect(page.locator("#ten-next")).toBeVisible();
  await page.clock.fastForward(6000);
  await expect(page.locator(".ten-question h2")).toHaveText(
    questionsFor("2026-12-28")[0].english,
  );
  await expect(page.locator(".ten-choices button:enabled")).toHaveCount(4);
  await page.locator(".ten-history-link").click();
  await expect(page.locator(".ten-day")).toContainText("1 / 1 問正解");
  await page.locator(".ten-day").click();
  await expect(page.locator(".ten-review summary")).toContainText(
    deck[0].english,
  );
  await expect(page.getByText("続きから解く")).toHaveCount(0);
});

test("登録済みのDUO単語と解答、履歴の相互移動", async ({ page }) => {
  const w = deck[0].words[0];
  await page.clock.setFixedTime(new Date(date + "T03:15:00Z"));
  await page.goto("/#hub/transfer");
  await page.locator("[name=text]").fill(
    JSON.stringify([
      {
        kind: "word",
        number: w.number,
        section: 1,
        en: w.form,
        ja: "テスト用の意味",
      },
    ]),
  );
  await page.getByRole("button", { name: "取り込み前に確認" }).click();
  await page.getByRole("button", { name: "この内容を登録" }).click();
  await expect(page.locator("#lib-count")).toBeVisible();
  await page.goto("/#hub/tenlog");
  await page.getByText("今日の10問を始める").click();
  await choice(page, deck[0].correct).click();
  await page.locator("a.ten-ref").first().click();
  await expect(page.locator(".ws-read")).toContainText("テスト用の意味");
  await page.locator(".detail-back").click();
  await expect(page.locator("#ten-next")).toBeVisible();
  await page.locator(".ten-history-link").click();
  const search = page.locator("#ten-search");
  await expect(page.locator(".ten-day small")).toContainText(w.form);
  for (const term of [
    "No." + w.number,
    w.form.toUpperCase(),
    w.meaning,
    deck[0].grammar,
  ]) {
    await search.fill(term);
    await expect(page.locator("#ten-matches summary")).toContainText(
      deck[0].english,
    );
    await expect(page.locator(".ten-day")).toBeHidden();
  }
  await search.fill("99999");
  await expect(page.locator("#ten-matches")).toContainText("0問");
  await search.clear();
  await page.locator(".ten-day").click();
  await page.locator(".ten-review summary").click();
  await expect(page.locator("a.ten-ref")).toHaveAttribute(
    "href",
    "#hub/read/en/word%3A" + w.number,
  );
  await page.getByText("続きから解く").click();
  await expect(page.locator(".ten-question h2")).toHaveText(deck[1].english);
});

test("オフラインでもホームの進捗が朝6時に切り替わる", async ({
  page,
  context,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.clock.install({ time: new Date(date + "T20:58:00Z") });
  await page.clock.pauseAt(new Date(date + "T20:59:50Z"));
  await page.goto("/#hub/home");
  const launch = page.locator(".ten-launch");
  await expect(launch).toContainText("0 / 10");
  await context.setOffline(true);
  await launch.click();
  await choice(page, 0).click();
  await expect(page.locator("#ten-next")).toBeVisible();
  await page.locator(".detail-back").click();
  await expect(launch).toContainText("1 / 10");
  await page.clock.fastForward(11000);
  await expect(launch).toContainText("0 / 10");
  await launch.click();
  await expect(page.locator(".ten-question h2")).toHaveText(
    questionsFor("2026-12-28")[0].english,
  );
});
