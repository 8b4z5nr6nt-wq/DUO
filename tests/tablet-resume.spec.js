import { test, expect } from "@playwright/test";
import {
  navigate,
  setDirection,
  setKind,
  setCount,
} from "../scripts/browser-navigation.mjs";

test.use({ viewport: { width: 1280, height: 894 }, hasTouch: true });
test.beforeEach(async ({ page }, info) => {
  test.skip(
    info.project.name !== "chromium-tablet" &&
      info.project.name !== "webkit-ipad",
  );
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "standalone", {
      value: true,
      configurable: true,
    });
    Object.defineProperties(screen, {
      width: { get: () => 894, configurable: true },
      height: { get: () => 1280, configurable: true },
      orientation: {
        get: () => ({
          type: window.mockPortrait ? "portrait-primary" : "landscape-primary",
        }),
        configurable: true,
      },
    });
  });
  await page.goto("/#data");
  await page.getByRole("button", { name: "開発用の架空データを追加" }).click();
  await expect(page.getByText("4 件登録済み")).toBeVisible();
  await navigate(page, "学習");
  await setKind(page, "word");
  await setDirection(page, "ja-en");
  await page.locator("[data-format=handwriting]").tap();
  await setCount(page, "2");
  await page.getByRole("button", { name: "学習を開始", exact: true }).tap();
  await expect(page.locator("#handwriting-answer")).toBeVisible();
});

async function bounds(page) {
  return page.evaluate(() => [
    Math.round(document.body.getBoundingClientRect().width),
    Math.round(
      document.querySelector(".panorama").getBoundingClientRect().width,
    ),
    Math.round(
      document.querySelector(".answer-controls").getBoundingClientRect().bottom,
    ),
  ]);
}

test("iPad横向きのまま縦横が入れ替わっても用紙幅と採点欄を戻し、分割と縦持ちは維持", async ({
  page,
}) => {
  const good = await bounds(page);
  expect(good.slice(0, 2)).toEqual([1280, 1280]);
  expect(good[2]).toBeLessThanOrEqual(894);
  for (let i = 0; i < 2; i++) {
    if (i)
      await page.getByRole("button", { name: "回答を確認", exact: true }).tap();
    await page.setViewportSize({ width: 894, height: 1280 });
    await page.evaluate(() => window.dispatchEvent(new Event("pageshow")));
    await expect.poll(() => bounds(page)).toEqual(good);
    await expect.poll(() => page.evaluate(() => visualViewport.scale)).toBe(1);
    await expect
      .poll(async () => (await page.locator("#pause").boundingBox()).x)
      .toBeLessThan(894);
    await page.setViewportSize({ width: 1280, height: 894 });
    await expect.poll(() => bounds(page)).toEqual(good);
    await expect.poll(() => page.evaluate(() => visualViewport.scale)).toBe(1);
    for (const sel of [
      "#pause",
      ".favorite-star",
      i ? "[data-pen-grade=correct]" : "#handwriting-answer",
      ".answer-controls .primary:visible",
    ]) {
      await expect
        .poll(() =>
          page
            .locator(sel)
            .first()
            .evaluate((el) => {
              const r = el.getBoundingClientRect();
              return (
                r.right > 894 &&
                el.contains(
                  document.elementFromPoint(r.right - 15, r.top + r.height / 2),
                )
              );
            }),
        )
        .toBe(true);
    }
  }
  await page.locator("[data-pen-grade=correct]").tap();
  const pad = page.locator("#handwriting-answer");
  await expect(pad).toBeVisible();
  const r = await pad.boundingBox();
  await page.touchscreen.tap(r.x + r.width - 35, r.y + r.height / 2);
  await expect(page.locator("#ink-undo")).toBeEnabled();
  await page.locator(".favorite-star").tap();
  await expect(page.locator(".favorite-star")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.setViewportSize({ width: 748, height: 894 });
  await expect.poll(async () => (await bounds(page))[0]).toBe(748);
  await page.evaluate(() => {
    window.mockPortrait = true;
    window.dispatchEvent(new Event("orientationchange"));
  });
  await page.setViewportSize({ width: 894, height: 1280 });
  await expect.poll(async () => (await bounds(page))[0]).toBe(894);
});

test("右端のタップが届かないときに一時停止から復帰し、ホームと答え合わせからも同じ問題を再開できる", async ({
  page,
}) => {
  const pad = page.locator("#handwriting-answer");
  const pause = page.locator("#pause");
  await pause.tap();
  await expect(pad).toHaveAttribute("aria-disabled", "true");
  await page.evaluate(() => {
    const hit = document.elementFromPoint.bind(document);
    document.elementFromPoint = (x, y) => (x >= 894 ? null : hit(x, y));
    window.dispatchEvent(new Event("focus"));
  });
  await expect
    .poll(async () => (await pause.boundingBox()).x)
    .toBeLessThan(894);
  await pause.tap();
  await page.evaluate(() => {
    delete document.elementFromPoint;
    window.dispatchEvent(new Event("resize"));
  });
  await expect
    .poll(async () => (await pause.boundingBox()).x)
    .toBeGreaterThan(894);
  await expect(pad).toHaveAttribute("aria-disabled", "false");
  const prompt = await page.locator(".prompt").innerText();
  await page.locator(".study-header .detail-back").tap();
  await page.getByRole("link", { name: /続きを再開/ }).tap();
  await expect(pad).toHaveAttribute("aria-disabled", "false");
  await expect(page.locator(".prompt")).toHaveText(prompt);
  await page.getByRole("button", { name: "回答を確認", exact: true }).tap();
  await pause.tap();
  await page.getByRole("button", { name: "学習を再開", exact: true }).tap();
  await expect(page.locator("#practice-answer")).toHaveAttribute(
    "aria-disabled",
    "false",
  );
  await expect(page.locator(".prompt")).toHaveText(prompt);
});
