import { test, expect } from "@playwright/test";
async function selectTab(page, tab) {
  await page.locator('#subject-tabs [data-tab="' + tab + '"]').click();
}
async function importFile(page, raw) {
  await page.goto("/#hub/transfer");
  await page.locator("[name=text]").fill(JSON.stringify(raw));
  await page.getByRole("button", { name: "取り込み前に確認" }).click();
  await page.getByRole("button", { name: "この内容を登録" }).click();
  await expect(page.locator("#lib-count")).toBeVisible();
}
const english = [
  {
    kind: "sentence",
    number: 1,
    section: 1,
    en: "A fictional example.",
    ja: "架空の例。",
  },
];
test("全教科で取り込み、検索、再開、結果と予定をつなぐ", async ({ page }) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "ホーム", exact: true }),
  ).toBeVisible();
  await importFile(page, english);
  await importFile(page, {
    format: "subject-cards",
    version: 1,
    subject: "ja",
    cards: [{ deck: "modern", number: 1, question: "架空の語", answer: "例" }],
  });
  await expect(page.locator("#lib-count")).toContainText("2問");
  await page.locator("#lib-query").fill("架空の語");
  await expect(page.locator("#lib-list .ws-row")).toHaveCount(1);
  await selectTab(page, "setup");
  await page.locator(".ws-study a[href='#setup']").click();
  await page.locator("[data-format=card]").click();
  await page.getByRole("button", { name: "学習を開始", exact: true }).click();
  await expect(page.locator("#subject-tabs")).toBeHidden();
  await page.locator("#flip-card").click();
  await page.getByRole("link", { name: "中断してホームへ" }).click();
  await page.getByRole("link", { name: /英語の続きを再開/ }).click();
  await expect(page.locator(".card-answer")).toBeVisible();
  await expect(page.locator(".prompt")).toHaveText("A fictional example.");
  await page.locator('[data-card-rating="2"]').click();
  await expect(page.getByRole("heading", { name: "学習結果" })).toBeVisible();
  await selectTab(page, "progress");
  await expect(page.locator(".ws-test")).toHaveCount(2);
  await page.goto("/#hub/testedit/new");
  await page.getByLabel("テスト名").fill("架空の実力試験");
  await page
    .getByRole("combobox", { name: "種類", exact: true })
    .selectOption("proficiency");
  await page.getByLabel("終了番号").fill("2");
  await page.getByRole("button", { name: "保存", exact: true }).click();
  await expect(page.locator(".ws-today")).toContainText("10%");
  await selectTab(page, "progress");
  await expect(page.locator(".ws-test").nth(1)).toContainText("架空の実力試験");
  await page.locator(".ws-test").nth(1).click();
  await page.getByRole("link", { name: "この範囲を学習" }).click();
  await expect(page.locator("#target-count")).toContainText("対象 1 問");
});
test("複数教科バックアップで後半に不正データがあっても登録しない", async ({
  page,
}) => {
  await page.goto("/#hub/transfer");
  await page.locator("[name=text]").fill(
    JSON.stringify({
      format: "duo-library",
      version: 1,
      subjects: {
        ja: {
          cards: [
            { deck: "modern", number: 1, question: "テスト", answer: "答え" },
          ],
        },
        en: { version: 1, items: [{}] },
      },
      preferences: { goal: 10, tests: [] },
    }),
  );
  await page.getByRole("button", { name: "取り込み前に確認" }).click();
  await expect(page.locator("#import-summary")).not.toBeEmpty();
  await expect(page.locator("#commit-import")).toHaveCount(0);
  await page.locator(".detail-back").click();
  await expect(page.locator("#lib-list a")).toHaveCount(0);
});

test("旧目標を一度だけ100問に更新し、その後の設定を保持する", async ({page}) => {
  await page.goto("/#hub/home");
  await expect(page.locator(".ws-total")).toContainText("/ 100 問");
  await page.evaluate(() => new Promise((resolve,reject) => {
    const req = indexedDB.open("duo-personal", 1);
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction("state", "readwrite");
      const store = tx.objectStore("state");
      store.delete("upgrade:goal100");
      const get = store.get("library");
      get.onsuccess = () => store.put({...get.result,goal:10}, "library");
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onabort = () => reject(tx.error);
    };
  }));
  await page.reload();
  await expect(page.locator(".ws-total")).toContainText("/ 100 問");
  await page.goto("/#hub/settings");
  await page.getByRole("link", { name: /学習の既定値/ }).click();
  await page.locator("#goal input").fill("10");
  await page.locator("#goal button").click();
  await expect(page.locator("#notice")).toContainText("保存しました");
  await page.reload();
  await expect(page.locator("#goal input")).toHaveValue("10");
});

test("編集・削除が履歴の当日テストへ反映され、表示設定と目標を復元する", async ({
  page,
}) => {
  await page.goto("/#hub/settings");
  await page.getByRole("link", { name: /^表示/ }).click();
  await page.locator("#ws-font").selectOption("large");
  await expect(page.locator("html")).toHaveAttribute("data-font-size", "large");
  await page.locator("#ws-motion").selectOption("reduce");
  await expect(page.locator("html")).toHaveAttribute("data-motion", "reduce");
  await page.locator("#workspace-settings").click();
  await page.getByRole("link", { name: /学習の既定値/ }).click();
  await page.locator("#goal input").fill("25");
  await page.locator("#goal button").click();
  await expect(page.locator("#notice")).toContainText("保存しました");
  await page.goto("/#hub/testedit/new");
  await page.getByLabel("テスト名").fill("日程変更の確認");
  await page
    .getByRole("combobox", { name: "種類", exact: true })
    .selectOption("proficiency");
  await page.getByRole("button", { name: "保存", exact: true }).click();
  await page.getByRole("link", { name: "予定を編集" }).click();
  await page.getByLabel("テスト名").fill("更新後の実力テスト");
  await page.getByRole("button", { name: "保存", exact: true }).click();
  await expect(page.locator(".ws-heading h1")).toHaveText("更新後の実力テスト");
  await selectTab(page, "progress");
  await page.getByRole("link", { name: /更新後の実力テスト/ }).click();
  await page.getByRole("link", { name: "予定を編集" }).click();
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "予定を削除" }).click();
  await expect(page.locator(".ws-calendar")).toBeVisible();
  await selectTab(page, "progress");
  await expect(page.locator("a.ws-test").nth(1)).toContainText("予定未登録");
  await page.reload();
  await selectTab(page, "home");
  await expect(page.locator(".ws-total")).toContainText("25 問");
  await expect(page.locator("html")).toHaveAttribute("data-motion", "reduce");
});

test("全教科バックアップを新しい保存領域に復元してオフラインで再学習できる", async ({
  page,
  browser,
  baseURL,
}) => {
  await importFile(page, english);
  await page.goto("/#hub/study");
  await page.locator(".ws-study a[href='#setup']").click();
  await page.locator("[data-format=card]").click();
  await page.getByRole("button", { name: "学習を開始", exact: true }).click();
  const star = page.locator(".study-header .favorite-star");
  await expect(star).toHaveText("☆");
  await star.click();
  await expect(star).toHaveText("★");
  await expect(page.locator("#study-marks")).toHaveCount(0);
  await star.click();
  await expect(star).toHaveText("☆");
  await star.click();
  await expect(star).toHaveAttribute("aria-pressed", "true");
  await page.locator("#flip-card").click();
  await page.locator('[data-card-rating="2"]').click();
  await expect(page.getByRole("heading", { name: "学習結果" })).toBeVisible();
  await selectTab(page, "data");
  await page.getByRole("link", { name: /バックアップと復元/ }).click();
  const nextDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "全教科をまとめて保存" }).click();
  const file = await (await nextDownload).path();
  const restored = await browser.newContext({ baseURL });
  try {
    const fresh = await restored.newPage();
    await fresh.goto("/#hub/transfer");
    await fresh.locator("input[type=file]").setInputFiles(file);
    await fresh.getByRole("button", { name: "取り込み前に確認" }).click();
    await fresh.getByRole("button", { name: "この内容を登録" }).click();
    await expect(fresh.locator("#lib-count")).toContainText("1問");
    await fresh.waitForFunction(() => !!navigator.serviceWorker.controller);
    await restored.setOffline(true);
    await fresh.reload();
    await selectTab(fresh, "home");
    await expect(fresh.locator(".ws-total")).toContainText("1 / 100 問");
    await fresh.locator(".ws-primary").click();
    await expect(fresh.locator("#flip-card")).toBeVisible();
    await expect(fresh.locator(".study-header .favorite-star")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  } finally {
    await restored.close();
  }
});

test("一覧から別解・番号・日本語を検索し、例文と関連語を往復して条件を保持する", async ({
  page,
}) => {
  await importFile(page, [
    {
      kind: "sentence",
      section: 1,
      number: 31,
      en: "Fictional pears grow here.",
      ja: "架空の梨が育つ。",
    },
    {
      kind: "word",
      section: 1,
      number: 99,
      en: "pears",
      ja: "梨",
      aliasesJa: ["なし"],
    },
  ]);
  await selectTab(page, "catalog");
  await expect(
    page.locator("#subject-tabs [data-tab=catalog]"),
  ).toHaveAttribute("aria-current", "page");
  const query = page.locator("#catalog-query");
  await query.fill("なし");
  await expect(page.locator(".catalog-item")).toHaveCount(1);
  await query.fill("３１");
  await page.locator(".catalog-item").click();
  await page.getByRole("link", { name: /pears 梨/ }).click();
  await expect(page.locator(".ws-read h1")).toHaveText("単語99");
  await expect(
    page.getByRole("link", { name: /Fictional pears grow here/ }),
  ).toBeVisible();
  await page.goBack();
  await page.goBack();
  await expect(query).toHaveValue("３１");
  await query.fill("梨");
  await page.locator('#catalog-type [data-type="sentence"]').click();
  await expect(page.locator(".catalog-item")).toContainText("Fictional pears");
  await page.locator('#catalog-type [data-type="word"]').click();
  await expect(page.locator(".catalog-item")).toHaveCount(1);
  await page.locator("#catalog-filter").click();
  await page.getByRole("link", { name: "英語・番号検索" }).click();
  await expect(page.locator("#query")).toBeVisible();
});

test("履歴のグラフと一覧を開き、戻ると直近テストと履歴タブを表示する", async ({
  page,
}) => {
  await page.goto("/#hub/history");
  await expect(page.locator(".week-bars [role=listitem]")).toHaveCount(7);
  await page.getByRole("link", { name: /学習履歴一覧/ }).click();
  await expect(page.locator("#period")).toBeVisible();
  await page.locator(".detail-back").click();
  await expect(page.locator("a.ws-test")).toHaveCount(2);
  await expect(page.locator('[data-tab="progress"]')).toHaveAttribute(
    "aria-current",
    "page",
  );
});

test("一覧は小型端末でも本文に画面の3分の2を確保し、複数ページを本文内で送れる", async ({
  page,
}) => {
  await importFile(
    page,
    Array.from({ length: 55 }, (_, i) => ({
      kind: "sentence",
      section: 1,
      number: i + 1,
      en: "An example " + (i + 1),
      ja: "例文" + (i + 1),
    })),
  );
  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [834, 1112],
    [844, 390],
  ]) {
    await page.setViewportSize({ width, height });
    await selectTab(page, "catalog");
    await page.locator('a[href="#hub/catalog/en"]').click();
    const list = page.getByRole("region", { name: "教材一覧" });
    await expect
      .poll(async () =>
        list.evaluate((el) => {
          const box = el.getBoundingClientRect();
          const tabs = document
            .querySelector("#subject-tabs")
            .getBoundingClientRect();
          return (
            box.height >= (innerHeight * 2) / 3 &&
            box.bottom <= tabs.top &&
            el.scrollHeight > el.clientHeight
          );
        }),
      )
      .toBe(true);
  }
  await page.getByRole("button", { name: "次へ", exact: true }).click();
  await expect(page.locator(".catalog-item").first()).toContainText("051");
  await expect(page.locator(".catalog-list")).toHaveJSProperty("scrollTop", 0);
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/#search");
  await expect
    .poll(() =>
      page
        .locator(".section-browser #list")
        .evaluate(
          (el) => el.getBoundingClientRect().height >= (innerHeight * 2) / 3,
        ),
    )
    .toBe(true);
});

test("ホーム画面起動ではタブを下端に置き、柿をヘッダーと追加用アイコンに使う", async ({
  page,
  context,
  browserName,
}) => {
  test.skip(browserName !== "chromium", "端末の安全領域をCDPで設定する");
  await context.addInitScript(() =>
    Object.defineProperty(navigator, "standalone", { value: true }),
  );
  await page.setViewportSize({ width: 393, height: 852 });
  const cdp = await context.newCDPSession(page);
  await cdp.send("Emulation.setSafeAreaInsetsOverride", {
    insets: { top: 59, bottom: 34 },
  });
  await page.goto("/#hub/home");
  await expect(page.locator(".ws-home h1")).toHaveText("ホーム");
  const brand = page.locator("#workspace-brand img");
  await expect(brand).toBeVisible();
  expect(
    await brand.evaluate(async (img) => {
      await img.decode();
      const touchIcon = document.querySelector(
        'link[rel="apple-touch-icon"][sizes="152x152"]',
      );
      return (
        img.naturalWidth === 152 &&
        new URL(touchIcon.href).pathname.split("/").pop() ===
          img.src.split("/").pop()
      );
    }),
  ).toBe(true);
  for (const tab of ["setup", "catalog", "progress", "data", "home"]) {
    await selectTab(page, tab);
    await expect
      .poll(() =>
        page.locator("#subject-tabs").evaluate((nav) => {
          const item = nav.querySelector("a").getBoundingClientRect();
          return [
            innerHeight - nav.getBoundingClientRect().bottom,
            innerHeight - item.bottom,
            item.height,
            nav.getBoundingClientRect().left,
          ];
        }),
      )
      .toEqual([0, 16, 44, 12]);
  }
  // Simulate a standalone layout viewport ending one status bar above the screen edge.
  await page.setViewportSize({ width: 393, height: 805 });
  await page.evaluate(() => {
    Object.defineProperty(screen, "height", { configurable: true, value: 852 });
    window.dispatchEvent(new Event("resize"));
  });
  const tabsFit = () => page.locator("#subject-tabs").evaluate((nav) => {
    return nav.getBoundingClientRect().bottom === visualViewport.height &&
      getComputedStyle(nav).paddingBottom === "0px" &&
      Array.from(nav.querySelectorAll("a")).every((tab) => {
        const box = tab.getBoundingClientRect();
        return tab.contains(document.elementFromPoint(box.x + box.width / 2, box.bottom - 1));
      });
  });
  await expect.poll(tabsFit).toBe(true);
  await selectTab(page, "catalog");
  await page.locator(".catalog-query input").focus();
  await page.setViewportSize({ width: 393, height: 495 });
  await expect.poll(tabsFit).toBe(true);
  await page.locator(".catalog-query input").blur();
  await page.setViewportSize({ width: 393, height: 805 });
  await expect.poll(tabsFit).toBe(true);
  await selectTab(page, "home");
  await expect(page.locator(".ws-home h1")).toHaveText("ホーム");
});

test("読み込み中はスマホのタブを隠し、教材の位置を詳細から戻っても保つ", async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 852 });
  await page.goto("/#hub/transfer");
  const tabs = page.locator("#subject-tabs");
  await expect(tabs).toBeHidden();
  await page.locator("[name=text]").focus();
  await page.setViewportSize({ width: 393, height: 490 });
  await expect(tabs).toBeHidden();
  const items = [10, 2].map(section => ({
    kind: "sentence", section, number: section, en: "Example " + section, ja: "練習"
  }));
  await page.locator("[name=text]").fill(JSON.stringify(items));
  await page.getByRole("button", { name: "取り込み前に確認" }).click();
  await expect(tabs).toBeHidden();
  await page.getByRole("button", { name: "この内容を登録" }).click();
  await expect(tabs).toBeVisible();
  await page.setViewportSize({ width: 393, height: 852 });
  await selectTab(page, "catalog");
  await page.locator('a[href="#hub/catalog/en"]').click();
  const picker = page.getByRole("slider", {name:"教材の位置"});
  await expect(page.locator(".catalog-item strong")).toHaveText(["Example 2", "Example 10"]);
  await expect(page.locator("#app")).not.toContainText("セクション");
  await page.locator("#catalog-query").fill("練習");
  await picker.press("ArrowRight");
  await expect(page.locator(".located strong")).toHaveText("Example 10");
  await page.locator(".located .catalog-item").click();
  await page.goBack();
  await expect(picker).toHaveValue("2");
  await expect(page.locator("#catalog-query")).toHaveValue("練習");
});

test("教科別一覧を切り替え、全教科検索と詳細からの戻り先を保つ", async ({ page }) => {
  await importFile(page, english);
  await importFile(page, { format: "subject-cards", version: 1, subject: "history",
    cards: [{ number: 1, question: "架空の人物", answer: "人物A", category: "person" }] });
  await selectTab(page, "catalog");
  const rows = page.locator(".catalog-entries .ws-row");
  await expect(rows).toHaveCount(4);
  await expect(page.locator(".catalog-item")).toHaveCount(0);
  await rows.filter({ hasText: "歴史総合" }).click();
  await expect(page.locator(".catalog-item")).toHaveCount(1);
  await page.locator(".catalog-item").click();
  await page.locator(".detail-back").click();
  await expect(page).toHaveURL(/#hub\/catalog\/history$/);
  await page.locator(".catalog-back").click();
  await page.locator("#catalog-query").fill("架空");
  await expect(page.locator(".catalog-item")).toHaveCount(2);
  await page.locator("#catalog-query").fill("");
  await rows.filter({ hasText: "国語" }).click();
  await expect(page.getByRole("link", { name: "教材を読み込む" })).toBeVisible();
});

test.describe("ホームの時間帯", () => {
  test.use({ timezoneId: "UTC" });
  test("風景を固定し、集中モードでは学習中だけ背景を隠す", async ({page}) => {
    await page.clock.setFixedTime(new Date("2026-06-01T12:00:00Z"));
    await importFile(page, english);
    await page.goto("/#hub/settings/display");
    const root = page.locator("html");
    await expect(root).toHaveAttribute("data-light", "day");
    await page.locator("#ws-scene").selectOption("night");
    await expect(root).toHaveAttribute("data-light", "night");
    await expect(root).toHaveCSS("color-scheme", "dark");
    await page.locator("#ws-study-background").selectOption("plain");
    await expect(root).toHaveAttribute("data-study-background", "plain");
    await page.reload();
    await expect(root).toHaveAttribute("data-light", "night");
    await expect(page.locator(".panorama")).toBeVisible();
    await page.goto("/#setup");
    await page.locator("[data-format=card]").click();
    await page.getByRole("button", {name:"学習を開始",exact:true}).click();
    await expect(page.locator("#flip-card")).toBeVisible();
    await expect(page.locator(".panorama")).toBeHidden();
    await page.locator("#flip-card").click();
    await expect(page.locator(".card-answer")).toContainText(english[0].ja);
    await expect(page.locator(".panorama")).toBeHidden();
    await page.getByRole("link", { name:"中断してホームへ" }).click();
    await expect(page.locator(".panorama")).toBeVisible();
    await page.goto("/#hub/settings/display");
    await page.locator("#ws-scene").selectOption("auto");
    await expect(root).toHaveAttribute("data-light", "day");
  });

  test("ホームの風景は現地時刻で切り替わり、再訪時に一度だけ動く", async ({
    page,
  }) => {
    await page.clock.install({ time: new Date("2026-06-01T04:59:55Z") });
    await page.clock.pauseAt(new Date("2026-06-01T04:59:58Z"));
    await page.goto("/#hub/home");
    const goal = page.locator(".ws-home .ws-today");
    const query = page.locator(".home-search input");
    await expect(page.locator("html")).toHaveAttribute("data-light", "night");
    await expect(goal).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await expect(page.locator("body > .landscape")).toHaveCount(1);
    await query.fill("保存");
    for (const [hours, name] of [
      [5, "morning"],
      [11, "day"],
      [16, "evening"],
      [19, "night"],
    ]) {
      await page.clock.fastForward(
        Date.UTC(2026, 5, 1, hours, 0, 1) -
          (await page.evaluate(() => Date.now())),
      );
      await expect(page.locator(".sky-motif ." + ({ morning: "dawn", day: "noon", evening: "dusk", night: "moonlight" })[name])).toBeVisible();
      await expect(page.locator("html")).toHaveAttribute("data-light", name);
      await expect(query).toHaveValue("保存");
    }
    const animations = () =>
      page
        .locator(".landscape")
        .evaluate((svg) =>
          svg
            .getAnimations({ subtree: true })
            .map((a) => a.effect.getTiming().duration),
        );
    await selectTab(page, "setup");
    await expect(page.locator(".panorama .mountains")).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("data-light", "night");
    await selectTab(page, "home");
    expect(await animations()).toContain(4500);
    await query.fill("入力中");
    await expect.poll(animations, { timeout: 6500 }).toEqual([]);
    await expect(query).toHaveValue("入力中");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await selectTab(page, "setup");
    await selectTab(page, "home");
    expect(await animations()).toEqual([]);
  });
});

test("一覧でマークと習得状況を絞り込み、答えを一問ずつ開く", async ({ page }) => {
  await importFile(page, [
    {...english[0], favorite:true},
    {...english[0], number:2, en:"The stars shine.", ja:"星が輝く。", review:true}
  ]);
  await selectTab(page, "catalog");
  await expect(page.locator(".course-tile")).toHaveCount(4);
  await page.locator("[data-shortcut=favorite]").click();
  const rows = page.locator(".catalog-item");
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText("fictional");
  await page.locator("#catalog-return").click();
  await expect(page.locator("[data-shortcut=review]")).toHaveCount(0);
  await expect(page.locator("#catalog-state option[value=review]")).toHaveCount(0);
  await page.locator(".course-tile[data-course=en]").click();
  await page.locator("#catalog-state").selectOption("new");
  await expect(rows).toHaveCount(2);
  await page.locator("#conceal").click();
  await expect(rows.locator("p").first()).toBeHidden();
  await page.locator(".reveal-one").first().click();
  await expect(rows.locator("p").first()).toBeVisible();
  await expect(rows.locator("p").last()).toBeHidden();
  await page.locator("#catalog-state").selectOption("done");
  await expect(rows).toHaveCount(0);
  await page.locator("#catalog-clear").click();
  await expect(rows).toHaveCount(2);
});

test("例文と単語の詳細で答えと補足を隠し、語義更新後も元の訳を保つ", async ({page}) => {
  await importFile(page, [english[0], {kind:"word",number:2,section:1,sentenceNumber:1,en:"example",ja:"例"}]);
  await importFile(page, {format:"duo-word-notes",version:1,words:[
    {number:2,en:"example",duoMeanings:"見本／例",etymology:"語の説明",etymologyKey:"example",ja:"上書き禁止"}
  ]});
  await selectTab(page, "catalog");
  await page.locator(".course-tile[data-course=en]").click();
  await page.locator("#conceal").click();
  await page.locator(".catalog-item").first().click();
  await expect(page.locator(".ws-read h1")).toHaveText("例文1");
  await expect(page.locator(".catalog-focus p")).toBeHidden();
  await expect(page.locator(".ws-read .ws-section .ws-row span")).toBeHidden();
  await page.locator("#read-toggle").click();
  await expect(page.locator(".catalog-focus p")).toHaveText("架空の例。");
  await page.locator(".ws-read .ws-section .ws-row").click();
  await expect(page.locator(".ws-read h1")).toHaveText("単語2");
  await expect(page.locator(".catalog-focus p")).toHaveText("例");
  await expect(page.getByText("見本／例")).toBeVisible();
  await expect(page.getByText("語の説明")).toBeVisible();
  await page.locator("#read-toggle").click();
  await expect(page.getByText("見本／例")).toBeHidden();
  await expect(page.getByText("語の説明")).toBeHidden();
  await expect(page.locator(".catalog-focus h2")).toHaveText("example");
  await expect(page.locator(".linked-material mark")).toHaveText("example");
});

test("一覧の絞り込みをそのまま学習設定へ渡し、星と前後の位置を保つ", async ({ page }) => {
  await importFile(page, [
    ...english,
    ...[1, 2, 3, 4].map(number => ({
      kind: "word", number, section: 1,
      en: "word " + number, ja: "単語" + number,
    })),
  ]);
  await page.goto("/#hub/catalog/en");
  await page.locator('[data-type="word"]').click();
  await page.locator("#catalog-query").fill("＃２－３ word");
  await expect(page.locator(".catalog-item")).toHaveCount(2);
  await page.locator(".catalog-star").first().click();
  await expect(page.locator(".catalog-star").first()).toHaveAttribute("aria-pressed","true");
  await page.locator("#conceal").click();
  await page.locator(".catalog-item").first().click();
  await expect(page.locator(".ws-read h1")).toHaveText("単語2");
  await expect(page.locator(".catalog-star")).toHaveAttribute("aria-pressed","true");
  await page.locator("#read-toggle").click();
  await page.getByRole("button",{name:"次の教材"}).click();
  await expect(page.locator(".ws-read h1")).toHaveText("単語3");
  await expect(page.locator(".catalog-focus p")).toBeHidden();
  await page.locator(".ws-read .detail-back").click();
  await expect(page.locator(".catalog-item")).toHaveCount(2);
  await page.locator("#catalog-study").click();
  await expect(page.locator("#target-count")).toContainText("対象 2 問");
  await expect(page.locator('input[name="kind"]')).toHaveValue("word");
  await page.locator("#setup-form [data-format=card]").click();
  await page.getByRole("button",{ name:"学習を開始", exact:true }).click();
  await expect(page.locator(".study-position")).toContainText("1 / 2 問");
  await page.goto("/#hub/catalog");
  await page.reload();
  await page.locator("[data-shortcut=favorite]").click();
  await expect(page.locator(".catalog-item")).toHaveCount(1);
  await page.locator(".catalog-star").click();
  await expect(page.locator(".catalog-item")).toHaveCount(0);
});
test("全教科の検索結果を教科別に学習し、国語と歴史の星を保存する", async ({page})=>{
  for(const subject of ["ja","history"]){
    await importFile(page,{format:"subject-cards",version:1,subject,cards:
     [1,2].map(number=>({deck:subject==="ja"?"modern":"general",number, question:"教材"+number,answer:"答え"+number}))});
  }
  await page.goto("/#hub/catalog");
  await page.locator("#catalog-query").fill("教材 #2");
  await expect(page.locator(".catalog-item")).toHaveCount(2);
  for(const b of await page.locator(".catalog-star").all()){
    await b.click();
    await expect(b).toHaveAttribute("aria-pressed","true");
  }
  await page.reload();
  await page.locator("[data-shortcut=favorite]").click();
  await expect(page.locator(".catalog-item")).toHaveCount(2);
  await page.locator("#catalog-study").click();
  await page.locator("[data-start=history]").click();
  await expect(page.locator("#app")).toContainText("対象 1問");
  await page.locator("#catalog-start").click();
  await expect(page.locator(".study-position")).toContainText("1 / 1 問");
  await expect(page.locator(".learning-card")).toContainText("教材2");
});

test("50件の区切りをまたいで読んだ後、その教材に戻り、全ページから学習する", async ({page})=>{
  await importFile(page, Array.from({length:55},(_,i)=>({
    kind:"sentence",number:i+1,section:1,en:"Example "+(i+1),ja:"例文"+(i+1)
  })));
  await page.goto("/#hub/catalog/en");
  const rows = page.locator(".catalog-item");
  await rows.last().click();
  await expect(page.locator(".ws-read h1")).toHaveText("例文50");
  await page.getByRole("button",{name:"次の教材"}).click();
  await expect(page.locator(".ws-read h1")).toHaveText("例文51");
  await page.locator(".ws-read .detail-back").click();
  await expect(rows).toHaveCount(5);
  await expect(rows.first()).toBeInViewport();
  await expect(rows.first()).toContainText("051");
  await page.locator("#catalog-study").click();
  await expect(page.locator("#target-count")).toContainText("対象 55 問");
  await page.locator(".detail-back").first().click();
  await expect(rows.first()).toContainText("051");
  await page.locator(".catalog-back").click();
  await expect(page.locator(".recent-item").first()).toContainText("例文51");
});

test("縦線をなぞり全体を移動しても絞り込まず、位置指定で先頭と末尾を行き来できる", async ({ page }) => {
  await importFile(page, Array.from({ length: 45 }, (_, i) => ({
    kind: "sentence", section: i + 1, number: i + 1, en: "Example " + (i + 1), ja: "練習"
  })));
  await page.goto("/#hub/catalog/en");
  const picker = page.getByRole("slider", { name: "教材の位置" });
  const { x, y, width, height } = await picker.boundingBox();
  await page.mouse.move(x + 2, y + height / 2);
  await page.mouse.down();
  await page.mouse.move(x + width - 2, y + height / 2, { steps: 10 });
  await expect(picker).toHaveValue("45");
  await page.mouse.up();
  await page.getByRole("button", { name: "1件戻る" }).click();
  await expect(page.locator(".located strong")).toHaveText("Example 44");
  await page.getByRole("button",{name:/位置を指定/}).click();
  await page.getByRole("spinbutton").fill("22");
  await page.getByRole("button",{name:"移動",exact:true}).click();
  await expect(page.locator(".located strong")).toHaveText("Example 22");
  await picker.press("Home");
  await expect(page.locator(".catalog-item")).toHaveCount(45);
});

test("ここから10件は例文から単語にまたがっても一覧の位置から始まる", async ({ page }) => {
  await importFile(page, Array.from({ length: 60 }, (_, i) => ({
    kind: i < 55 ? "sentence" : "word",
    number: (i % 55) + 1,
    en: "Example " + (i + 1),
    ja: "例" + (i + 1),
  })));
  await page.goto("/#hub/catalog/en");
  await page.locator(".scale-info button").click();
  const field = page.locator(".position-scale dialog input");
  await field.fill("61");
  await expect(page.locator(".start-here")).toBeDisabled();
  await field.fill("59");
  await expect(page.locator(".start-here")).toHaveText("ここから2件を学習");
  await field.fill("51");
  await expect(page.locator(".scale-example")).toHaveText("Example 51");
  await page.getByRole("button", { name: "ここから10件を学習" }).click();
  await expect(page.locator("#target-count")).toHaveText("対象 10 問");
  await page.locator("[data-format=card]").click();
  await page.locator(".study-startbar .primary").click();
  await expect(page.locator(".prompt")).toHaveText("Example 51");
});

test("詳細の星を押すとその場で切り替わり、再読み込み後も残る", async ({ page }) => {
  await importFile(page, english);
  await page.goto("/#hub/catalog/en");
  await page.locator(".catalog-item").click();
  const star = page.locator(".catalog-star");
  await star.click();
  await expect(star).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(star).toHaveAttribute("aria-pressed", "true");
  await star.click();
  await expect(star).toHaveAttribute("aria-pressed", "false");
});
