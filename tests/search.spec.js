import { navigate } from "../scripts/browser-navigation.mjs";
import { test, expect } from "@playwright/test";

async function demo(page) {
  await page.goto("/#data");
  await page.getByRole("button", { name: "開発用の架空データを追加" }).click();
  await expect(page.getByText("4 件登録済み")).toBeVisible();
  await navigate(page, "検索");
}

const stage = (page) => page.locator(".section-stage");
const toggle = (page) => page.locator("#browse-mode");
const meter = (page) => page.getByRole("slider", { name: "教材の位置" });
async function expectItems(page, items) {
  await expect(stage(page).locator(".item-number")).toHaveText(items);
}
async function importSparseFictionalItems(page) {
  // 架空データだけで、未登録番号・未登録セクションを飛ばす動作を確認する。
  const items = [
    {
      kind: "sentence",
      number: 1,
      section: 1,
      en: "A glass bird sings.",
      ja: "ガラスの鳥が歌う。",
    },
    {
      kind: "sentence",
      number: 7,
      section: 5,
      en: "The paper moon floats.",
      ja: "紙の月が浮かぶ。",
    },
    {
      kind: "sentence",
      number: 8,
      section: 5,
      en: "A blue castle dances.",
      ja: "青い城が踊る。",
    },
    {
      kind: "sentence",
      number: 40,
      section: 9,
      en: "My clock grows flowers.",
      ja: "私の時計に花が咲く。",
    },
    { kind: "word", number: 1, section: 1, en: "glass bird", ja: "ガラスの鳥" },
    { kind: "word", number: 20, section: 9, en: "paper moon", ja: "紙の月" },
  ];
  await page.goto("/#data");
  await page.locator("#import-text").fill(JSON.stringify(items));
  await page.getByRole("button", { name: "取り込み前に確認" }).click();
  await page.getByRole("button", { name: "この内容を登録" }).click();
  await expect(page.getByText("6 件登録済み")).toBeVisible();
  await navigate(page, "検索");
}

async function touchSession(page, context) {
  const cdp = await context.newCDPSession(page);
  await cdp.send("Emulation.setTouchEmulationEnabled", {
    enabled: true,
    maxTouchPoints: 2,
  });
  return cdp;
}

async function touchStroke(page, cdp, target, direction) {
  await target.scrollIntoViewIfNeeded();
  await target.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .map((animation) => animation.finished.catch(() => {})),
    ),
  );
  const box = await target.boundingBox();
  if (!box) throw new Error("スワイプ対象が見つかりません。");
  const distance = Math.min(150, box.width * 0.5);
  const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const delta =
    direction === "up"
      ? { x: 0, y: -75 }
      : { x: direction === "left" ? -distance : distance, y: 0 };
  const start = {
    x: center.x - delta.x / 2,
    y: center.y,
  };
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ ...start, id: 0, radiusX: 1, radiusY: 1 }],
  });
  for (let step = 1; step <= 6; step++) {
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [
        {
          x: start.x + (delta.x * step) / 6,
          y: start.y + (delta.y * step) / 6,
          id: 0,
          radiusX: 1,
          radiusY: 1,
        },
      ],
    });
    await page.waitForTimeout(16);
  }
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
}

async function touchTap(cdp, target) {
  await target.scrollIntoViewIfNeeded();
  await target.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .map((animation) => animation.finished.catch(() => {})),
    ),
  );
  const box = await target.boundingBox();
  if (!box) throw new Error("タップ対象が見つかりません。");
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [
      { x: box.x + box.width / 2, y: box.y + box.height / 2, id: 0 },
    ],
  });
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
}

test("例文・単語をそれぞれ全件番号順に表示し、訳や品詞を保つ", async ({
  page,
}) => {
  await demo(page);
  await expect(toggle(page)).toHaveText("例文 ⇄");
  await expectItems(page, ["例文001", "例文002"]);
  await expect(stage(page).locator(".item-en").first()).toHaveText(
    "My robot grows blue tomatoes.",
  );
  await expect(stage(page).locator(".item-ja").first()).toHaveText(
    "私のロボットは青いトマトを育てます。",
  );
  await expect(page.locator(".search-summary")).toHaveText("2 件");
  await expect(page.locator(".section-tabs")).toHaveCount(0);
  await toggle(page).click();
  await expect(toggle(page)).toHaveText("単語 ⇄");
  await expectItems(page, ["単語001", "単語002"]);
  await expect(stage(page).locator(".item-en").first()).toHaveText(
    "moon garden",
  );
  await expect(stage(page).locator(".item-ja").first()).toHaveText("月の庭");
  await expect(stage(page).locator(".item-meta").first()).toContainText(
    "名詞（架空の表現）",
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBe(true);
});

test("選択モード内の全教材を英語・日本語・別解・番号で検索する", async ({
  page,
}) => {
  await demo(page);
  const query = page.getByLabel("番号・英語・日本語");
  await query.fill("DRAGON");
  await expectItems(page, ["例文002"]);
  await expect(page.locator(".search-summary")).toHaveText("1 / 2 件");
  await query.fill("ロボット");
  await expectItems(page, ["例文001"]);
  await query.fill("001");
  await expectItems(page, ["例文001"]);

  await toggle(page).click();
  await expectItems(page, ["単語001"]);
  await query.fill("月面の庭");
  await expectItems(page, ["単語001"]);
  await query.fill("sparkle");
  await expectItems(page, ["単語002"]);
  await query.fill("fictional-no-match");
  await expect(stage(page).locator("a.list-item")).toHaveCount(0);
  await expect(
    stage(page).getByText("条件に合う単語・熟語がありません。", {
      exact: true,
    }),
  ).toBeVisible();
  await expect(page.locator(".search-summary")).toHaveText("0 / 2 件");
  await query.fill("");
  await expect(stage(page).locator("a.list-item")).toHaveCount(2);
});

test("未登録の場合は空表示、旧リンクは全体検索に移動する", async ({ page }) => {
  await page.goto("/#search");
  await expect(stage(page)).toContainText("例文はまだ登録されていません。");
  await expect(meter(page)).toBeHidden();
  await toggle(page).click();
  await expect(stage(page)).toContainText(
    "単語・熟語はまだ登録されていません。",
  );
  await demo(page);
  await page.goto("/#section/999");
  await expect(page).toHaveURL(/#search$/);
  await expect(stage(page).locator(".list-item")).toHaveCount(2);
});

test("登録番号の隙間を飛ばして移動し、全角の番号範囲で絞り込む", async ({
  page,
}) => {
  await importSparseFictionalItems(page);
  await expectItems(page, ["例文001", "例文007", "例文008", "例文040"]);
  await meter(page).press("End");
  await expect(page.locator(".located")).toContainText("例文040");
  await page.locator("#query").fill("＃７～８");
  await expectItems(page, ["例文007", "例文008"]);
  // 同じフレーム内で取得し、画面全体のフェード移動中も行間だけを比較する。
  const [first, second] = await stage(page)
    .locator("a.list-item")
    .evaluateAll((rows) =>
      rows.map((row) => {
        const { x, y, height } = row.getBoundingClientRect();
        return { x, y, height };
      }),
    );
  expect(Math.abs(first.x - second.x)).toBeLessThan(2);
  expect(second.y).toBeGreaterThanOrEqual(first.y + first.height - 1);
});

test("詳細の前後移動は登録済みの同じ種類だけにし、マークと一覧の検索条件を保持する", async ({
  page,
}) => {
  await importSparseFictionalItems(page);
  await stage(page).locator("a.list-item").first().click();
  await expect(
    page.getByRole("heading", { name: "例文 1", exact: true }),
  ).toBeVisible();
  await expect(page.locator("#detail-position")).toHaveText("1 / 4");
  await expect(page.locator("#detail-previous")).toBeDisabled();
  await page.locator("#detail-next").focus();
  await page.locator("#detail-next").press("Enter");
  await expect(
    page.getByRole("heading", { name: "例文 7", exact: true }),
  ).toBeVisible();
  await expect(page.locator("#detail-next")).toBeFocused();
  await page.locator("#detail-next").click();
  await expect(
    page.getByRole("heading", { name: "例文 8", exact: true }),
  ).toBeVisible();
  await page.locator("#detail-next").click();
  await expect(
    page.getByRole("heading", { name: "例文 40", exact: true }),
  ).toBeVisible();
  await expect(page.locator("#detail-next")).toBeDisabled();
  await expect(
    page.getByRole("heading", { name: "例文 40", exact: true }),
  ).toBeFocused();
  await page.locator("#detail-previous").click();
  await expect(
    page.getByRole("heading", { name: "例文 8", exact: true }),
  ).toBeVisible();
  await page.getByRole("link", { name: "一覧へ", exact: true }).click();
  await expect(page.locator(".located")).toContainText("例文008");
  await toggle(page).click();
  await page.getByLabel("番号・英語・日本語").fill("001");
  await expectItems(page, ["単語001"]);
  await stage(page).locator("a.list-item").first().click();
  await page.getByRole("button", { name: "☆ お気に入り", exact: true }).click();
  await expect(page.locator("#review")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "★ お気に入り解除", exact: true }),
  ).toBeVisible();
  await page.getByRole("link", { name: "一覧へ", exact: true }).click();
  await expect(toggle(page)).toHaveText("単語 ⇄");
  await expect(page.getByLabel("番号・英語・日本語")).toHaveValue("001");
  await expectItems(page, ["単語001"]);
  await expect(stage(page).locator(".item-meta").first()).toContainText(
    "お気に入り",
  );
  await expect(stage(page).locator(".item-meta").first()).not.toContainText(
    "要復習",
  );
  await page.reload();
  await toggle(page).click();
  await expect(stage(page).locator(".item-meta").first()).toContainText(
    "お気に入り",
  );
});

test("実際のタッチで教材と詳細を左右移動し、縦操作や通常タップを妨げない", async ({
  page,
  context,
  browserName,
}) => {
  test.skip(browserName !== "chromium", "CDP で実際のタッチイベントを送る検証");
  await demo(page);
  const cdp = await touchSession(page, context);
  await touchStroke(
    page,
    cdp,
    stage(page).locator("a.list-item.located"),
    "left",
  );
  await expect(meter(page)).toHaveValue("2");
  await expect(page).toHaveURL(/#search$/);
  await touchStroke(
    page,
    cdp,
    stage(page).locator("a.list-item.located"),
    "up",
  );
  await expect(meter(page)).toHaveValue("2");
  await touchStroke(
    page,
    cdp,
    stage(page).locator("a.list-item.located"),
    "right",
  );
  await expect(meter(page)).toHaveValue("1");
  await expect(page).toHaveURL(/#search$/);
  // スワイプ直後でも次の意図したタップは問題の詳細を開く。
  await touchTap(cdp, stage(page).locator("a.list-item.located"));
  await expect(
    page.getByRole("heading", { name: "例文 1", exact: true }),
  ).toBeVisible();
  await touchStroke(page, cdp, page.locator(".focus-card .prompt"), "left");
  await expect(
    page.getByRole("heading", { name: "例文 2", exact: true }),
  ).toBeVisible();
  await touchStroke(page, cdp, page.locator(".focus-card .prompt"), "right");
  await expect(
    page.getByRole("heading", { name: "例文 1", exact: true }),
  ).toBeVisible();
  await touchStroke(page, cdp, page.locator(".focus-card .prompt"), "right");
  await expect(
    page.getByRole("heading", { name: "例文 1", exact: true }),
  ).toBeVisible();
  await cdp.detach();
});

test("矢印キー・横ホイールでも移動でき、入力中と縦ホイールでは移動しない", async ({
  page,
}) => {
  await demo(page);
  await page.getByLabel("番号・英語・日本語").focus();
  await page.keyboard.press("ArrowRight");
  await expect(meter(page)).toHaveValue("1");
  await page.getByLabel("番号・英語・日本語").evaluate((input) => input.blur());
  await page.keyboard.press("ArrowRight");
  await expect(meter(page)).toHaveValue("2");
  await page.keyboard.press("ArrowLeft");
  await expect(meter(page)).toHaveValue("1");
  await meter(page).focus();
  await page.keyboard.press("ArrowRight");
  await expect(meter(page)).toHaveValue("2");
  await expect(meter(page)).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await expect(meter(page)).toHaveValue("1");
  await expect(meter(page)).toBeFocused();
  await stage(page).locator("a.list-item.located").hover();
  await page.mouse.wheel(0, 70);
  await expect(meter(page)).toHaveValue("1");
  await stage(page).locator("a.list-item.located").hover();
  // モバイルエミュレーションでは wheel 値が端末の画素密度で割られる。
  await page.mouse.wheel(360, 0);
  await expect(meter(page)).toHaveValue("2");
});

test("画面のフェード表示は動きを減らす設定に従う", async ({ page }) => {
  await page.addInitScript(() => {
    const animate = Element.prototype.animate;
    window.routeFades = [];
    Element.prototype.animate = function (...args) {
      if (this.closest("#app") && args[1]?.fill === "backwards")
        window.routeFades.push({ hash: location.hash, delay: args[1].delay });
      return animate.apply(this, args);
    };
  });
  await demo(page);
  await navigate(page, "ホーム");
  await expect
    .poll(() => page.evaluate(() => window.routeFades.at(-1)?.hash))
    .toBe("#home");
  expect(
    await page.evaluate(() =>
      window.routeFades.some((f) => f.hash === "#home" && f.delay > 0),
    ),
  ).toBe(true);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await navigate(page, "検索");
  await expect(page.locator("#browse-mode")).toBeVisible();
  expect(await page.evaluate(() => window.routeFades.at(-1)?.hash)).toBe(
    "#home",
  );
});
