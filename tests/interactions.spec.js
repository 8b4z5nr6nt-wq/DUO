import { test, expect } from "@playwright/test";
import { navigate, sheet, closeSheet, setKind, setMode, setDirection } from "../scripts/browser-navigation.mjs";
async function stored(page) {
  return page.evaluate(async () => {
    const db = await new Promise((resolve) => {
      const r = indexedDB.open("duo-personal", 1);
      r.onsuccess = () => resolve(r.result);
    });
    const data = await new Promise((resolve) => {
      const r = db.transaction("state").objectStore("state").get("current");
      r.onsuccess = () => resolve(r.result);
    });
    db.close();
    return data;
  });
}
async function seed(page, items) {
  await page.goto("/#data");
  await page.locator("#import-text").fill(JSON.stringify(items));
  await page
    .getByRole("button", { name: "取り込み前に確認", exact: true })
    .click();
  await page
    .getByRole("button", { name: "この内容を登録", exact: true })
    .click();
  await expect(
    page.getByText(`${items.length} 件登録済み`, { exact: true }),
  ).toBeVisible();
}
const data = [
  {
    kind: "sentence",
    number: 1,
    section: 1,
    en: "The robot painted a moon.",
    ja: "ロボットが月を描いた。",
  },
  {
    kind: "sentence",
    number: 2,
    section: 2,
    en: "A star shines.",
    ja: "星が光る。",
  },
  {
    kind: "word",
    number: 1,
    section: 1,
    sentenceNumber: 1,
    en: "paint",
    ja: "描く",
    sentenceForm: "painted",
    sentenceTranslation: "描いた",
  },
];
async function swipe(page, side) {
  const card = page.locator(".swipe-card");
  await card.scrollIntoViewIfNeeded();
  await card.evaluate(() =>
    Promise.allSettled(document.getAnimations().map((a) => a.finished)),
  );
  const box = await card.boundingBox();
  const x = box.x + box.width / 2,
    y = box.y + box.height * 0.7,
    dx = side === "right" ? 110 : -110;
  if (
    (await page.evaluate(() => navigator.maxTouchPoints > 0)) &&
    page.context().browser().browserType().name() === "chromium"
  ) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x, y, id: 7 }],
    });
    for (let i = 1; i <= 6; i++)
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ x: x + (dx * i) / 6, y, id: 7 }],
      });
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
    await cdp.detach();
  } else {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y, { steps: 6 });
    await page.mouse.up();
  }
}

test("メニューは閉じている間項目を隠し、Escと選択で閉じ、単語の復習10問の空状態を表示", async ({
  page,
}) => {
  await page.goto("/#home");
  await expect(
    page.locator("#app-menu a[href='#home']"),
  ).toBeHidden();
  await page.getByRole("button", { name: "メニューを開く" }).click();
  await expect(
    page.getByRole("dialog", { name: "メニュー", exact: true }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("button", { name: "メニューを開く" }),
  ).toBeFocused();
  await navigate(page, "単語の復習10問");
  await expect(
    page.getByText("対象の単語がまだありません。", { exact: false }),
  ).toBeVisible();
  await expect(
    page.getByRole("dialog", { name: "メニュー", exact: true }),
  ).toBeHidden();
});
test("単語カードをめくっても元の単語が訳と一緒に残る", async ({ page }) => {
  await seed(page, data);
  await navigate(page, "学習");
  await setKind(page, "word");
  await setMode(page, "card");
  await page.getByRole("button", { name: "学習を開始", exact: true }).click();
  await page.locator("#flip-card").click();
  await expect(page.locator(".prompt")).toHaveText("paint");
  await expect(page.locator(".card-answer")).toContainText("描く");
  await expect(page.locator(".word-review")).toContainText("paint");
  await expect(page.locator(".word-example mark")).toHaveText("painted");
});

test("カードは時間切れで答えも表示し、単語タップは対応する訳だけ、左右スワイプを一度ずつ記録", async ({
  page,
}) => {
  await seed(page, data);
  await navigate(page, "学習");
  await setMode(page, "card");
  await sheet(page,"options-sheet");
  await page.getByLabel("時間制限を使う").check();
  await page.getByLabel("制限時間（秒）", { exact: true }).fill("2");
  await page.getByLabel("ヒントを使う").uncheck();
  await closeSheet(page);
  await page.getByRole("button", { name: "学習を開始", exact: true }).click();
  await expect(page.locator(".card-answer")).toBeHidden();
  await page.getByRole("button", { name: "painted", exact: true }).click();
  await expect(page.locator("#card-word-meaning")).toHaveText("描いた");
  await expect(page.locator(".card-answer")).toBeHidden();
  await page.getByRole("button", { name: "一時停止", exact: true }).click();
  await page.waitForTimeout(2100);
  await expect(page.locator(".card-answer")).toBeHidden();
  await page.getByRole("button", { name: "再開", exact: true }).click();
  await expect(page.locator(".card-answer")).toContainText(
    "ロボットが月を描いた。",
  );
  await expect(page.locator(".prompt")).toHaveText("The robot painted a moon.");
  await swipe(page, "right");
  await expect(page.locator(".prompt")).toHaveText("A star shines.");
  await expect(page.locator(".card-answer")).toContainText("星が光る。");
  await swipe(page, "left");
  await expect(
    page.getByRole("heading", { name: "学習結果", exact: true }),
  ).toBeVisible();
  const s = await stored(page);
  expect(
    s.sessions.at(-1).attempts.map((a) => [a.number, a.rating, a.correctness]),
  ).toEqual([
    [1, 2, "unknown"],
    [2, 0, "unknown"],
  ]);
});
test("検索の上部横メーターは番号順に移動し検索で絞り込める", async ({
  page,
}) => {
  await seed(page, data);
  await navigate(page, "検索");
  const slider = page.getByRole("slider", {name:"教材の位置"});
  await expect(slider).toHaveAttribute("max","2");
  await slider.press("End");
  await expect(page.locator(".located")).toContainText("例文002");
  await slider.press("Home");
  await expect(page.locator(".located")).toContainText("例文001");
  await page.getByLabel("番号・英語・日本語").fill("star");
  await expect(slider).toBeHidden();
  await expect(page.locator(".section-stage")).toContainText("A star shines.");
});
test("引用符と通貨記号は入力欄に用意し、文字部分を入力して正解として記録", async ({
  page,
}) => {
  await seed(page, [
    {
      kind: "sentence",
      number: 1,
      section: 1,
      en: "“Hello” costs $25.",
      ja: "架空の出題文です。",
    },
  ]);
  await navigate(page, "学習");
  await setDirection(page, "ja-en");
  await sheet(page,"options-sheet");
  await page.getByLabel("時間制限を使う").uncheck();
  await page.getByLabel("ヒントを使う").uncheck();
  await closeSheet(page);
  await page.getByRole("button", { name: "学習を開始", exact: true }).click();
  await page.locator("#answer-form").waitFor();
  await expect(page.locator(".fixed-letter")).toHaveText(["“", "”", "$", "."]);
  if (await page.evaluate(() => matchMedia("(pointer: fine)").matches)) {
    await expect(page.locator(".letter-keys")).toBeHidden();
    await expect(page.locator("#answer")).toBeFocused();
    await page.keyboard.type("Hellocosts25");
  } else {
    await expect(page.locator("#answer")).toHaveAttribute("inputmode","none");
    for (const key of "⇧hellocosts25") await page.locator(`[data-letter="${key}"]`).click();
  }
  await expect(page.locator("#answer")).toHaveValue("“Hello” costs $25.");
  await page.getByRole("button", { name: "回答を確認", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "一致率 100% · 正解" }),
  ).toBeVisible();
  await page.locator("#auto-next").click();
  await expect(
    page.getByRole("heading", { name: "学習結果", exact: true }),
  ).toBeVisible();
  expect((await stored(page)).sessions.at(-1).attempts[0].answer).toBe(
    "“Hello” costs $25.",
  );
});
test("単語の復習10問はキーボードで覚えた単語を日本語から英語で出し通常設定を保持", async ({
  page,
}) => {
  await seed(page, [
    { kind: "word", number: 1, section: 1, en: "moon", ja: "月" },
  ]);
  await navigate(page, "学習");
  await setKind(page, "word");
  await setDirection(page, "ja-en");
  await sheet(page,"options-sheet");
  await page.getByLabel("時間制限を使う").uncheck();
  await page.getByLabel("ヒントを使う").uncheck();
  await closeSheet(page);
  await page.getByRole("button", { name: "学習を開始", exact: true }).click();
  await page
    .getByRole("textbox", { name: "あなたの回答", exact: true })
    .fill("moon");
  await page.getByRole("button", { name: "回答を確認", exact: true }).click();
  await page.locator("#auto-next").click();
  await expect(
    page.getByRole("heading", { name: "学習結果", exact: true }),
  ).toBeVisible();
  const before = (await stored(page)).settings;
  await navigate(page, "単語の復習10問");
  await expect(page.locator(".prompt")).toHaveText("月");
  await expect(page.locator("#answer")).toBeVisible();
  expect((await stored(page)).settings).toEqual(before);
  await page.getByRole("button", { name: "スキップ", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "学習結果", exact: true }),
  ).toBeVisible();
  const s = await stored(page);
  expect(s.sessions).toHaveLength(2);
  expect(s.sessions.at(-1).direction).toBe("ja-en");
  expect(s.sessions.at(-1).attempts).toHaveLength(1);
});

test("長い学習カードは縦操作で動かず、ページ送りで最後まで読める", async ({
  page,
}) => {
  await seed(page, [
    {
      kind: "sentence",
      number: 1,
      section: 1,
      en: "A robot paints a moon. ".repeat(30).trim(),
      ja: "ロボットが月を描く。".repeat(40),
    },
  ]);
  await navigate(page, "学習");
  await setMode(page, "card");
  await sheet(page,"options-sheet");
  await page.getByLabel("時間制限を使う").uncheck();
  await closeSheet(page);
  await page.getByRole("button", { name: "学習を開始", exact: true }).click();
  const card = page.locator(".swipe-card");
  const bounds = await card.boundingBox();
  await card.click();
  await expect(page.locator(".card-question")).toBeVisible();
  await expect(page.locator(".card-answer")).toBeVisible();
  expect(await card.boundingBox()).toEqual(bounds);
  const pager = page.getByRole("group", { name: "本文のページ送り" });
  const next = pager.getByRole("button", { name: "本文の次のページ" });
  await expect(next).toBeEnabled();
  const offsets = () =>
    page.evaluate(() =>
      [
        document.scrollingElement,
        document.querySelector("#app"),
        ...document.querySelectorAll(".card-question,.card-answer"),
      ].map((el) => el.scrollTop),
    );
  const before = await offsets();
  const box = await page.locator(".card-answer").boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, 400);
  if (page.context().browser().browserType().name() === "chromium") {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Emulation.setTouchEmulationEnabled", {
      enabled: true,
      maxTouchPoints: 2,
    });
    const point = (y) => ({
      x: box.x + box.width / 2,
      y: box.y + box.height * y,
    });
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [point(0.8)],
    });
    for (const y of [0.7, 0.6, 0.5, 0.4, 0.3])
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [point(y)],
      });
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
    await cdp.detach();
  }
  expect(await offsets()).toEqual(before);
  const count = Number(
    (await pager.locator("output").textContent()).split("/")[1],
  );
  for (let i = 1; i < count; i++) await next.click();
  await expect(next).toBeDisabled();
  expect(
    await page
      .locator(".card-question,.card-answer")
      .evaluateAll((regions) =>
        regions.every(
          (el) => el.scrollHeight - el.clientHeight - el.scrollTop <= 2,
        ),
      ),
  ).toBe(true);
  expect((await offsets()).slice(0, 2)).toEqual(before.slice(0, 2));
});

for (const mode of ["text", "choice", "scribble", "handwriting"]) {
  test(`単語の回答後だけ用例と和訳を表示する ${mode}`, async ({ page }) => {
    await seed(page, [data[0], data[1], {
      ...data[2], duoMeanings: "描く・塗る", etymology: "pingere（描く）", partOfSpeech: "動詞",
    }, ...["draw", "read", "walk"].map((en, i) => ({
      kind: "word", number: i+2, section: 1, en, ja: "例" + i,
    }))]);
    await navigate(page, "学習");
    await setKind(page, "word");
    await setDirection(page, "ja-en");
    await setMode(page, mode);
    await closeSheet(page);
    await page.getByRole("button", { name: "学習を開始", exact: true }).click();
    await expect(page.locator(".word-example")).toHaveCount(0);
    await expect(page.locator(".word-review, .choice-pair")).toHaveCount(0);
    if (mode === "text") {
      await page.locator(".spelling").waitFor();
      if (await page.evaluate(() => matchMedia("(pointer: fine)").matches)) {
        await page.keyboard.type("pax");
        await page.keyboard.press("Backspace");
        await page.keyboard.type("int");
      } else for (const key of "pax⌫int") await page.locator(`[data-letter="${key}"]`).click();
      await expect(page.locator("#answer")).toHaveValue("paint");
    }
    if (mode === "choice") {
      await page.locator("#unknown-choice").click();
      await expect(page.locator(".choice-correct")).toContainText("paint");
      await expect(page.locator(".choice-pair")).toHaveCount(4);
      await expect(page.locator(".choice-correct .choice-pair")).toHaveText("描く");
      await expect(page.locator("[data-choice]").filter({hasText:"read"}).locator(".choice-pair")).toHaveText("例1");
    } else {
      if (mode === "scribble") await page.locator("#answer").fill("paint");
      if (mode === "handwriting") await page.locator("#handwriting-answer").click();
      await page.getByRole("button", { name: "回答を確認" }).click();
    }
    await expect(page.locator(".word-example mark")).toHaveText("painted");
    await expect(page.locator(".word-example")).toContainText("ロボットが月を描いた。");
    await expect(page.locator(".word-review dd")).toHaveText(["動詞","描く・塗る","pingere（描く）"]);
    await page.locator(".word-review dd").last().scrollIntoViewIfNeeded();
    await expect(page.locator(".word-review dd").last()).toBeInViewport();
  });
}
test("英日4択で採点後に各訳の右側に英語を示し、次の問題では隠す",async ({page})=>{
  const extra = ["draw","read","walk"].map((en,i)=>({
    kind:"word", number:i+2, section:1, en, ja:"例"+i,
  }));
  await seed(page,[...data,...extra]);
  await navigate(page,"学習");
  await setKind(page,"word");
  await setDirection(page,"en-ja");
  await setMode(page,"choice");
  await closeSheet(page);
  await page.getByRole("button",{name:"学習を開始",exact:true}).click();
  await expect(page.locator(".choice-pair")).toHaveCount(0);
  await page.locator("[data-choice]").filter({hasText:"例0"}).click();
  for(const {en,ja} of [data[2],...extra]){
    const row=page.locator("[data-choice]").filter({hasText:ja});
    await expect(row.locator(".choice-pair")).toHaveText(en);
    const left=await row.locator(".choice-text").boundingBox();
    const right=await row.locator(".choice-pair").boundingBox();
    expect(right.x).toBeGreaterThan(left.x);
  }
  await page.locator("#auto-next").click();
  await expect(page.locator(".prompt")).toHaveText("draw");
  await expect(page.locator(".choice-pair, .word-review")).toHaveCount(0);
});
test("スマホの英文入力で単語をまたいで入力と削除ができる",async ({page})=>{
  test.skip(!test.info().project.use.hasTouch, "タッチ端末のキー配置");
  await page.setViewportSize({width:360,height:640});
  await seed(page,[{kind:"sentence",number:1,section:1,en:"Take it back. This is a long question to check the layout on a small mobile device.",ja:"取り消して。小さなスマホでも長い問題文が隠れず、入力中に読み返せることを確認します。"}]);
  await navigate(page,"学習");
  await setDirection(page,"ja-en");
  await page.getByRole("button",{name:"学習を開始",exact:true}).click();
  await expect(page.locator(".spelling")).toBeVisible();
  for(const size of [[360,640],[320,568],[390,844],[568,320]]){
    await page.setViewportSize({width:size[0],height:size[1]});
    await page.waitForTimeout(150);
    const prompt=await page.locator(".prompt").boundingBox();
    const keys=await page.locator(".letter-keys").boundingBox();
    const controls=await page.locator(".answer-controls").boundingBox();
    expect(prompt.height).toBeGreaterThan(22);
    expect(keys.y+keys.height).toBeLessThanOrEqual(controls.y+1);
    expect(controls.y+controls.height).toBeLessThanOrEqual(size[1]);
  }
  await page.setViewportSize({width:360,height:640});
  for(const key of "⇧takei⌫⌫eitb") await page.locator(`[data-letter="${key}"]`).click();
  await expect(page.locator("#answer")).toHaveValue("Take it b");
});

for (const kind of ["word", "sentence"]) {
  test(`キーボードで正誤を保ったまま同じ問題を解き直せる ${kind}`, async ({ page }) => {
    await seed(page, [{ kind, number: 1, section: 1, en: "go on", ja: "続ける" }]);
    await navigate(page, "学習");
    await setKind(page, kind);
    await setDirection(page, "ja-en");
    await setMode(page, "text");
    await closeSheet(page);
    await page.getByRole("button", { name: "学習を開始", exact: true }).click();
    const retry = page.getByRole("button", { name: "解き直す", exact: true });
    for (const answer of ["xxxx", "go on", "go on"]) {
      await expect(page.locator(".prompt")).toHaveText("続ける");
      await expect(page.locator("#answer")).toHaveValue("");
      await page.locator("#answer").fill(answer);
      await page.getByRole("button", { name: "回答を確認" }).click();
      await expect(retry).toBeInViewport();
      if ((await stored(page)).sessions.at(-1).attempts.length === 2) break;
      await retry.click();
    }
    await page.locator("#auto-next").click();
    await expect(page.getByRole("heading", { name: "学習結果", exact: true })).toBeVisible();
    const attempts = (await stored(page)).sessions.at(-1).attempts;
    expect(attempts.map(a => a.correctness)).toEqual(["incorrect", "correct", "correct"]);
    expect(attempts.map(a => a.retry)).toEqual([false, true, true]);
    expect(attempts[1].rating).toBe(attempts[2].rating);
  });
}

test("PCの文字枠で空白を越えて削除し、クリックした位置を修正してEnterで採点", async ({ page }) => {
  test.skip(test.info().project.use.hasTouch, "物理キーボードの操作");
  await seed(page, [{ kind: "sentence", number: 1, section: 1, en: "Go on!", ja: "続けて！" }]);
  await navigate(page, "学習");
  await setDirection(page, "ja-en");
  await page.getByRole("button", { name: "学習を開始", exact: true }).click();
  const field = page.locator("#answer");
  await expect(field).toBeFocused();
  await page.keyboard.type("Go");
  await expect(field).toHaveValue("Go ");
  await page.keyboard.press("Backspace");
  await expect(field).toHaveValue("G");
  await page.keyboard.type("oxn");
  await expect(field).toHaveValue("Go xn!");
  await page.locator(".guide-word").nth(1).locator("span").first().click();
  await page.keyboard.press("Delete");
  await page.keyboard.type("o");
  await expect(field).toHaveValue("Go on!");
  await page.keyboard.press("Enter");
  await expect(page.locator("#retry-now")).toBeVisible();
  await page.locator("#retry-now").click();
  await expect(field).toBeFocused();
  await expect(field).toHaveValue("");
});

test("キーボード採点の直後に誤字と正しい文字を色分けし、解き直すと強調が消える", async ({ page }) => {
  await seed(page, [{ kind: "sentence", number: 1, section: 1, en: "Cat and dog.", ja: "猫と犬。" }]);
  await navigate(page, "学習");
  await setDirection(page, "ja-en");
  await setMode(page, "text");
  await closeSheet(page);
  await page.getByRole("button", { name: "学習を開始", exact: true }).click();
  await page.locator("#answer").fill("Cxtanddig");
  await page.getByRole("button", { name: "回答を確認" }).click();
  const errors = page.locator(".answer-comparison del");
  const correct = page.locator(".answer-comparison ins");
  await expect(errors).toHaveText(["x", "i"]);
  await expect(correct).toHaveText(["a", "o"]);
  const night = (await page.locator("html").getAttribute("data-light")) === "night";
  await expect(errors.first()).toHaveCSS("color", night ? "rgb(255, 182, 189)" : "rgb(171, 23, 53)");
  await expect(correct.first()).toHaveCSS("color", night ? "rgb(131, 239, 206)" : "rgb(0, 100, 68)");
  await page.locator("#retry-now").click();
  await page.locator("#answer").fill("Catanddog");
  await page.getByRole("button", { name: "回答を確認" }).click();
  await expect(page.locator(".answer-comparison")).toBeVisible();
  await expect(errors).toHaveCount(0);
  await expect(correct).toHaveCount(0);
});

for (const kind of ["sentence", "word"]) {
  test(`キーボード採点後だけ例文の単語と文中の形を表示する ${kind}`, async ({ page }) => {
    await seed(page, [
      data[0], data[2],
      { kind: "word", number: 2, section: 1, sentenceNumber: 1, en: "moon", ja: "月" },
      { kind: "word", number: 3, section: 1, en: "sun", ja: "太陽" },
    ]);
    await navigate(page, "学習");
    await setKind(page, kind);
    await setDirection(page, "ja-en");
    await setMode(page, "text");
    await closeSheet(page);
    await page.getByRole("button", { name: "学習を開始", exact: true }).click();
    const list = page.locator(".sentence-vocabulary");
    await expect(list).toHaveCount(0);
    await page.getByRole("button", { name: "回答を確認" }).click();
    await expect(list.locator("strong")).toHaveText(["paint", "moon"]);
    await expect(list).toContainText("文中の形 painted");
    await expect(list).toContainText("描いた");
    await expect(list).toContainText("月");
    if (kind === "sentence") {
      const star = list.locator(".favorite-star").first();
      await star.click();
      await expect(star).toHaveText("★");
      await expect(page.locator(".study-header .favorite-star")).toHaveText("☆");
      expect((await stored(page)).items.find(i => i.kind === "word" && i.number === 1).favorite).toBe(true);
    }
    await page.locator("#retry-now").click();
    await expect(list).toHaveCount(0);
  });
}

test("手書き中は下部ボタンと練習欄の下の文字を選択せず、スクリブルでは編集できる", async ({ page }, info) => {
  if (info.project.name.endsWith("tablet"))
    await page.setViewportSize({ width: 1280, height: 894 });
  await seed(page, [data[0], data[2]]);
  await navigate(page, "学習");
  await setKind(page, "sentence");
  await setDirection(page, "ja-en");
  await page.locator("[data-format=handwriting]").click();
  await page.getByRole("button", { name: "学習を開始", exact: true }).click();

  const submit = page.getByRole("button", { name: "回答を確認", exact: true });
  const footer = page.locator(".answer-controls");
  const unselectable = async (target) => {
    await expect(target).toHaveCSS("user-select", "none");
    expect(await target.evaluate((el) => {
      const event = new Event("selectstart", { bubbles: true, cancelable: true });
      return el.dispatchEvent(event);
    })).toBe(false);
  };
  await unselectable(footer);
  await unselectable(submit);
  await unselectable(page.locator("#finish"));
  await page.locator("#input-method").selectOption("scribble");
  const input = page.locator("#answer");
  await expect(input).toHaveCSS("user-select", "text");
  await input.fill("The robot");
  await input.evaluate((el) => el.setSelectionRange(4, 9));
  await input.press("r");
  await expect(input).toHaveValue("The r");
  await page.locator("#input-method").selectOption("handwriting");
  await submit.click();

  const heading = page.locator("#vocabulary-title");
  await heading.scrollIntoViewIfNeeded();
  const box = await heading.boundingBox();
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + 2, y);
  await page.mouse.down();
  await page.mouse.move(box.x + 94, y, { steps: 8 });
  await page.mouse.up();
  expect(await page.evaluate(() => window.getSelection().toString())).toBe("");
  await unselectable(heading);
  await unselectable(page.locator(".pen-solution"));
  await unselectable(page.locator("[data-pen-grade=correct]"));
  await page.locator("#practice-jump").click();
  await page.locator("#practice-answer").click();
  await expect(page.locator("#practice-undo")).toBeEnabled();
  await page.locator("[data-pen-grade=correct]").click();
  await expect(page.getByRole("heading", { name: "学習結果", exact: true })).toBeVisible();
});
