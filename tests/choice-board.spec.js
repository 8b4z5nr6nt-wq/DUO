import { test, expect } from "@playwright/test";
import {
  setMode,
  setKind,
  setDirection,
  sheet,
  closeSheet,
} from "../scripts/browser-navigation.mjs";

async function start(page, count = 8, reverse = false, timed = false) {
  await page.goto("/#hub/transfer");
  await page.locator("[name=text]").fill(
    JSON.stringify(
      Array.from({ length: count }, (_, i) => [
        {
          kind: "sentence",
          number: i + 1,
          en: "I like object" + (i + 1) + ".",
          ja: "例文" + (i + 1),
        },
        {
          kind: "word",
          number: i + 1,
          en: "object" + (i + 1),
          ja: "意味" + (i + 1),
          sentenceNumber: i + 1,
        },
      ]).flat(),
    ),
  );
  await page.getByRole("button", { name: "取り込み前に確認" }).click();
  await page.getByRole("button", { name: "この内容を登録" }).click();
  await expect(page.locator("#lib-count")).toBeVisible();
  await page.goto("/#setup");
  await setKind(page, "word");
  await setDirection(page, reverse ? "ja-en" : "en-ja");
  await setMode(page, "choice");
  await sheet(page, "options-sheet");
  if (timed) await page.locator("[name=limit]").fill("2");
  else await page.getByLabel("時間制限を使う").uncheck();
  await closeSheet(page);
  await page.getByRole("button", { name: "学習を開始", exact: true }).click();
}
const tile = (page, n) => page.locator('[data-slot="' + n + '"]');
async function saved(page) {
  return await page.evaluate(async () => {
    const db = await new Promise((resolve) => {
      const req = indexedDB.open("duo-personal");
      req.onsuccess = () => resolve(req.result);
    });
    const s = await new Promise((resolve) => {
      const req = db.transaction("state").objectStore("state").get("current");
      req.onsuccess = () => resolve(req.result);
    });
    db.close();
    return { attempts: s.sessions.at(-1).attempts, active: s.activeStudy };
  });
}
test("PC・タブレットで6問を同時に表示し、スマホは横向きでも1問を保つ", async ({
  page,
  isMobile,
  viewport,
}) => {
  await start(page);
  if (isMobile && viewport.width < 600) {
    await expect(page.locator("#answer-form [data-choice]")).toHaveCount(4);
    await page.setViewportSize({ width: 844, height: 390 });
    await expect(page.locator("#answer-form [data-choice]")).toHaveCount(4);
    await expect(page.locator(".multi-grid")).toHaveCount(0);
    return;
  }
  await expect(page.locator(".multi-tile")).toHaveCount(6);
  await expect(page.locator("[data-choice]")).toHaveCount(24);
  const sizes = isMobile
    ? [
        [600, 800],
        [768, 1024],
        [1024, 768],
        [834, 1194],
        [1194, 834],
      ]
    : [
        [1280, 720],
        [1024, 650],
        [1600, 900],
      ];
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    await expect
      .poll(() =>
        page
          .locator(".multi-tile")
          .evaluateAll((rows) => new Set(rows.map((r) => r.offsetLeft)).size),
      )
      .toBe(isMobile && height > width ? 2 : 3);
    await expect
      .poll(() =>
        page.locator("[data-choice]").evaluateAll((buttons) =>
          buttons.every((b) => {
            const r = b.getBoundingClientRect();
            const body = b.closest(".multi-body").getBoundingClientRect();
            return (
              r.top >= body.top &&
              r.bottom <= body.bottom + 1 &&
              r.left >= 0 &&
              r.right <= innerWidth &&
              r.bottom <= innerHeight &&
              r.top > 0
            );
          }),
        ),
      )
      .toBe(true);
  }
  await page.setViewportSize({ width: isMobile ? 540 : 820, height: 900 });
  await expect(page.locator("#answer-form [data-choice]")).toHaveCount(4);
  await page.setViewportSize({ width: 1280, height: 720 });
  await expect(page.locator(".multi-tile")).toHaveCount(6);
  await page.locator("#one-at-time").click();
  await expect(page.locator("#answer-form [data-choice]")).toHaveCount(4);
  await page.getByRole("button", { name: "6問表示" }).click();
  await expect(page.locator(".multi-tile")).toHaveCount(6);
});
test.describe("PC・タブレットの6問同時練習", () => {
  test.beforeEach(async ({ isMobile, viewport }) =>
    test.skip(isMobile && viewport.width < 600),
  );
  test("好きな順で解き、約3秒後に回答した枠だけを差し替える", async ({
    page,
    isMobile,
  }) => {
    // Browser time, independent of delays in the test runner or IndexedDB.
    await page.clock.install({ time: new Date("2026-01-01T10:00:00Z") });
    await start(page);
    await expect(page.locator(".multi-grid")).toBeVisible();
    await page.clock.pauseAt(new Date("2026-01-01T10:02:00Z"));
    const fourth = tile(page, 3),
      first = tile(page, 0);
    const answer = fourth.getByRole("button", { name: "意味4", exact: true });
    if (isMobile) await answer.tap();
    else await answer.click();
    await expect(fourth.locator(".multi-solution")).toContainText("正解");
    await expect(fourth.locator(".word-example mark")).toHaveText("object4");
    await page.clock.runFor(1000);
    if (isMobile) {
      await page.setViewportSize({ width: 1194, height: 834 });
      await first.locator("[data-unknown]").tap();
    } else await first.locator("[data-unknown]").click();
    await expect(first.locator(".multi-solution")).toContainText("意味1");
    await page.clock.runFor(1900);
    await expect(fourth.locator(".multi-solution")).toBeVisible();
    await page.clock.runFor(350);
    await expect(fourth.locator("h2")).toHaveText("object7");
    await expect(first.locator(".multi-solution")).toBeVisible();
    await page.clock.runFor(1000);
    await expect(first.locator("h2")).toHaveText("object8");
    await expect(page.locator(".multi-tile h2")).toHaveText([
      "object8",
      "object2",
      "object3",
      "object7",
      "object5",
      "object6",
    ]);
    const s = await saved(page);
    expect(s.attempts.map((a) => [a.number, a.correctness])).toEqual([
      [4, "correct"],
      [1, "incorrect"],
    ]);
    expect(s.active.ids.slice(s.active.index)).toEqual(
      [2, 3, 5, 6, 7, 8].map((n) => "word:" + n),
    );
  });
  test("連続回答・一時停止・再読込・最後の自動遷移", async ({
    page,
    isMobile,
  }) => {
    await start(page, 6, true);
    await page.locator(".multi-tile").evaluateAll((cards) => {
      for (const card of cards.slice(1)) {
        const b = card.querySelector("[data-choice]");
        b.click();
        b.click();
      }
    });
    await expect(page.locator(".multi-solution")).toHaveCount(5);
    await page.locator("#pause").click();
    if (isMobile) {
      await page.setViewportSize({ width: 520, height: 1024 });
      await expect(page.locator("#answer-form [data-choice]")).toHaveCount(4);
    }
    await page.reload();
    await expect(page.locator("#pause")).toHaveText("再開");
    if (isMobile) await page.setViewportSize({ width: 768, height: 1024 });
    await page.waitForTimeout(3200);
    await expect(page.locator(".multi-solution")).toHaveCount(5);
    await page.locator("#pause").click();
    await tile(page, 0)
      .getByRole("button", { name: "object1", exact: true })
      .click();
    await expect(tile(page, 0).locator(".multi-solution")).toHaveText(/正解/);
    await expect(
      page.getByRole("heading", { name: "学習結果", exact: true }),
    ).toBeVisible({ timeout: 7500 });
    const s = await saved(page);
    expect(s.attempts.map((a) => a.number)).toEqual([2, 3, 4, 5, 6, 1]);
    expect(s.active).toBeUndefined();
  });
  test("時間制限は選んだ枠のみ、数字キーでも採点できる", async ({ page }) => {
    await start(page, 8, false, true);
    await tile(page, 2).locator("h2").click();
    await expect(tile(page, 2).locator(".multi-solution")).toContainText(
      "時間切れ",
    );
    await expect(page.locator(".multi-solution")).toHaveCount(1);
    await page.keyboard.press("2");
    await expect(tile(page, 0).locator(".multi-solution")).toBeVisible();
    await page.locator("#finish").click();
    await expect(
      page.getByRole("heading", { name: "学習結果", exact: true }),
    ).toBeVisible();
    const s = await saved(page);
    expect(s.attempts.map((a) => a.number)).toEqual([3, 1]);
  });
});
