import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import {
  navigate,
  setKind,
  setCount,
  setDirection,
  sheet,
  closeSheet,
} from "../scripts/browser-navigation.mjs";

const ink = JSON.parse(
  readFileSync(new URL("./fixtures/pen-strokes.json", import.meta.url)),
);
async function setup(page, items, direction = "ja-en", kind = "word") {
  await page.goto("/#data");
  await page.locator("#import-text").fill(
    JSON.stringify(
      items.map(([en, ja], i) => ({
        section: 1,
        number: i + 1,
        kind,
        en,
        ja,
      })),
    ),
  );
  await page.locator("#preview-import").click();
  await page.locator("#apply-import").click();
  await expect(
    page.getByText(items.length + " 件登録済み", { exact: true }),
  ).toBeVisible();
  await expect(page.locator("#connection")).toContainText("オフライン準備完了");
  await navigate(page, "学習");
  await setKind(page, kind);
  await setDirection(page, direction);
  await page.locator("[data-format=handwriting]").click();
  await setCount(page, String(items.length));
  await sheet(page, "options-sheet");
  await page.getByLabel("時間制限を使う").uncheck();
  await page.getByLabel("ヒントを使う").uncheck();
  await closeSheet(page);
  await page.getByRole("button", { name: "学習を開始", exact: true }).click();
}

async function draw(canvas, ...words) {
  await expect(canvas).toHaveAttribute("aria-disabled", "false");
  await canvas.evaluate(
    (el, lines) => {
      const rect = el.getBoundingClientRect();
      const scale = Math.min(1.55, rect.width / 108, rect.height / 160);
      for (const [row, strokes] of lines.entries())
        for (const stroke of strokes) {
          for (const [i, [x, y]] of stroke.entries()) {
            const last = i === stroke.length - 1;
            el.dispatchEvent(
              new PointerEvent(
                i === 0 ? "pointerdown" : last ? "pointerup" : "pointermove",
                {
                  bubbles: true,
                  cancelable: true,
                  pointerType: "pen",
                  pointerId: 72,
                  isPrimary: true,
                  pressure: last ? 0 : 0.54,
                  button: 0,
                  buttons: last ? 0 : 1,
                  clientX: rect.left + rect.width * 0.09 + scale * x,
                  clientY: rect.top + scale * (13 + y + row * 58),
                },
              ),
            );
          }
        }
    },
    words.map((word) => (typeof word === "string" ? ink[word] : word)),
  );
}
async function write(page, ...words) {
  await draw(page.locator("#handwriting-answer"), ...words);
  await page.getByRole("button", { name: "回答を確認", exact: true }).click();
  await expect(page.locator(".ink-reading")).toHaveAttribute(
    "data-result",
    /^(correct|incorrect|unknown)$/,
    { timeout: 20000 },
  );
}
async function attempts(page) {
  await expect(
    page.getByRole("heading", { name: "学習結果", exact: true }),
  ).toBeVisible();
  return page.evaluate(async () => {
    const db = await new Promise((ok) => {
      const r = indexedDB.open("duo-personal", 1);
      r.onsuccess = () => ok(r.result);
    });
    const state = await new Promise((ok) => {
      const r = db.transaction("state").objectStore("state").get("current");
      r.onsuccess = () => ok(r.result);
    });
    db.close();
    return state.sessions.at(-1).attempts;
  });
}

test("筆跡を端末内で自動判定し、英単語の正誤と手動変更を記録する", async ({
  page,
  context,
}) => {
  test.setTimeout(65000);
  await setup(page, [
    ["cat", "猫"],
    ["dog", "犬"],
    ["bird", "鳥"],
    ["cat book", "猫の本"],
  ]);
  await write(page, "cat");
  await expect(page.locator("#ink-text")).toContainText("cat");
  await expect(page.locator("#correctness")).toHaveValue("correct");
  await page.locator("#ink-next").click();
  await write(page, "book");
  await expect(page.locator("#ink-text")).toContainText("book");
  await expect(page.locator("#correctness")).toHaveValue("incorrect");
  await page.locator("#ink-next").click();
  await write(page, "cat");
  await page.locator("#ink-change").click();
  await page.locator("[data-pen-grade=correct]").click();
  await expect(page.locator("#handwriting-answer")).toBeVisible();
  await context.setOffline(true);
  await page.reload();
  await page.locator("#pause").click();
  await write(page, "cat", "book");
  await expect(page.locator("#ink-text")).toContainText("cat book");
  await page.locator("#ink-next").click();
  const records = await attempts(page);
  expect(records.map((a) => a.correctness)).toEqual([
    "correct",
    "incorrect",
    "correct",
    "correct",
  ]);
  expect(records.map((a) => a.answer)).toEqual(["cat", "book", "", "cat book"]);
  expect(records.map((a) => a.rating)).toEqual([2, 0, 2, 2]);
  expect(records[3].drawing.strokes.length).toBe(
    ink.cat.length + ink.book.length,
  );
});

test("日本語の読み取りと修正、読めない線の自己採点", async ({ page }) => {
  test.setTimeout(50000);
  await setup(
    page,
    [
      ["Japan", "日本"],
      ["river", "川"],
      ["mountain", "山"],
    ],
    "en-ja",
  );
  await write(page, "日本");
  await expect(page.locator("#ink-text")).toContainText("日本");
  await expect(page.locator("#correctness")).toHaveValue("correct");
  await page.locator("#ink-next").click();
  await write(page, "山");
  await expect(page.locator("#correctness")).toHaveValue("incorrect");
  await page.locator("#ink-edit").click();
  await expect(page.locator("#ink-next")).toBeDisabled();
  await expect(page.locator("#ink-revision")).toHaveCSS("user-select", "text");
  await page.locator("#ink-revision").fill("川");
  await page.getByRole("button", { name: "再判定" }).click();
  await expect(page.locator("#correctness")).toHaveValue("correct");
  await page.locator("#ink-next").click();
  await write(page, "line");
  await expect(page.locator("#correctness")).toHaveValue("unknown");
  await expect(page.locator("#ink-next")).toBeHidden();
  await page.locator("[data-pen-grade=incorrect]").click();
  expect((await attempts(page)).map((a) => a.correctness)).toEqual([
    "correct",
    "correct",
    "incorrect",
  ]);
});

test("文字認識を使えない端末でも手動で採点できる", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "Worker", { value: undefined });
  });
  await setup(page, [["book", "本"]]);
  await write(page, "book");
  await expect(page.locator("#ink-advice")).toContainText(
    "文字認識を利用できません",
  );
  await expect(page.locator("#correctness")).toHaveValue("unknown");
  await page.locator("[data-pen-grade=correct]").click();
  const stored = await attempts(page);
  expect(stored[0].correctness).toBe("correct");
  expect(stored[0].drawing.strokes.length).toBe(ink.book.length);
});

test("書き取り練習の筆跡は判定・記録と独立し、次の問題に残らない", async ({
  page,
}, info) => {
  await setup(page, [
    ["book", "本"],
    ["cat", "猫"],
  ]);
  await write(page, "cat");
  const original = page.locator("#handwriting-review");
  const submitted = await original.getAttribute("data-drawing");
  const practice = page.locator("#practice-answer");
  const undo = page.locator("#practice-undo");
  await expect(undo).toBeDisabled();
  await expect(page.locator(".pen-solution")).toContainText("book");
  await expect(page.locator("#correctness")).toHaveValue("incorrect");
  const initialHeight = (await practice.boundingBox()).height;
  await page.locator("#practice-jump").click();
  expect((await practice.boundingBox()).height).toBeGreaterThan(initialHeight);
  await expect(practice).toBeInViewport({ ratio: 0.98 });
  await expect(page.locator(".pen-solution")).toBeInViewport();
  await draw(practice, "book");
  await expect(undo).toBeEnabled();
  await undo.click();
  await page.locator("#practice-redo").click();
  await page.locator("#practice-clear").click();
  await expect(page.locator("#practice-clear")).toBeDisabled();
  await undo.click();
  await expect(page.locator("#practice-clear")).toBeEnabled();
  await expect(original).toHaveAttribute("data-drawing", submitted);
  await expect(page.locator("#ink-text")).toContainText("cat");
  await expect(page.locator("#correctness")).toHaveValue("incorrect");
  if (info.project.name === "chromium-tablet") {
    await page.setViewportSize({ width: 1194, height: 834 });
    await expect(page.locator(".pen-solution")).toBeInViewport();
    await expect(practice).toBeInViewport({ ratio: 0.98 });
  }
  await page.getByRole("button", { name: "回答に戻る" }).click();
  await expect(original).toBeVisible();
  await page.locator("#pause").click();
  await expect(practice).toHaveAttribute("aria-disabled", "true");
  await page.locator("#pause").click();
  await expect(page.locator("#practice-clear")).toBeEnabled();
  await page.locator("#ink-next").click();
  await expect(practice).toHaveCount(0);
  await write(page, "cat");
  await expect(undo).toBeDisabled();
  await expect(page.locator("#practice-clear")).toBeDisabled();
  await page.locator("#ink-next").click();
  const records = await attempts(page);
  expect(records.map((a) => a.correctness)).toEqual(["incorrect", "correct"]);
  expect(records[0].answer).toBe("cat");
  expect(records[0].drawing).toEqual(JSON.parse(submitted));
});

test("別の例文の案内と一語の読み取り修正を判定・履歴に反映する", async ({
  page,
}) => {
  const right = "These notebooks fit in my bag.";
  const misread = "These notebooks frt in my bag.";
  // Deterministic OCR disagreements, independent of future model updates.
  await page.addInitScript(
    ({ right, misread }) => {
      window.Worker = class {
        postMessage({ id, prepare }) {
          if (prepare) return;
          const variants = [
            misread,
            misread,
            right.replace("notebooks", "notebocks"),
          ];
          const lines = [
            variants.map((text) => ({ text, mean: 0.89, min: 0.35 })),
          ];
          queueMicrotask(() => this.onmessage({ data: { id, lines } }));
        }
        terminate() {}
      };
    },
    { right, misread },
  );
  await setup(
    page,
    [
      ["The next train leaves at ten.", "次の電車は十時発です。"],
      [right, "このノートは私のかばんに入ります。"],
    ],
    "ja-en",
    "sentence",
  );
  await write(page, "book");
  await expect(page.locator("#ink-advice")).toContainText("例文2に近い");
  await expect(page.locator("#ink-advice")).toContainText("出題は例文1");
  await expect(page.locator("#correctness")).toHaveValue("incorrect");
  await page.locator("#ink-next").click();
  await write(page, "book");
  await expect(page.locator("#correctness")).toHaveValue("unknown");
  await page.getByRole("button", { name: "「frt」を「fit」に修正" }).click();
  await expect(page.locator("#ink-text")).toContainText(right);
  await expect(page.locator("#correctness")).toHaveValue("correct");
  await page.locator("#ink-next").click();
  const records = await attempts(page);
  expect(records.map((a) => a.correctness)).toEqual(["incorrect", "correct"]);
  expect(records.map((a) => a.answer)).toEqual([misread, right]);
});

test("傾きと揺れで読みが割れた英単語を再読し、端末内で採点する", async ({
  page,
}) => {
  await setup(page, [["book", "本"]]);
  // Slant and wobble the same ink. The first two views of this fixture
  // produce "book" and "boak" in PP-OCRv5 mobile.
  const tilted = ink.book.map((stroke) =>
    stroke.map(([x, y]) => [
      x + 0.28 * y + 1.35 * Math.cos(x * y + 3),
      y + 3 * Math.sin(x / 5.2) + 1.35 * Math.cos(x * y),
    ]),
  );
  await write(page, tilted);
  await expect(page.locator("#ink-text")).toContainText("book");
  await expect(page.locator("#correctness")).toHaveValue("correct");
});

test("英文の読みが崩れた箇所と脱落した語を分けて示し、訂正後は下線を消す", async ({
  page,
}) => {
  await page.addInitScript(() => {
    window.Worker = class {
      postMessage({ id, prepare }) {
        if (prepare) return;
        const text =
          id === 1
            ? "The blue ro bot lives inour t in y vil a ge"
            : "All the little birds flew the room today";
        const lines = [
          [
            { text, mean: 0.89, min: 0.23 },
            { text, mean: 0.82, min: 0.19 },
          ],
        ];
        queueMicrotask(() => this.onmessage({ data: { id, lines } }));
      }
      terminate() {}
    };
  });
  const answer = "The blue robot lives in our tiny village.";
  await setup(
    page,
    [
      [answer, "青いロボットは小さな村に住んでいます。"],
      [
        "All the little birds flew into the room today.",
        "小鳥はみんな部屋に飛び込みました。",
      ],
    ],
    "ja-en",
    "sentence",
  );
  await write(page, "book");
  await expect(page.locator(".ink-check")).toHaveText("village.");
  await expect(page.locator("#ink-text")).toHaveText("8語中7語一致");
  await expect(page.locator("#ink-source p")).toBeHidden();
  await page.locator("#ink-source summary").click();
  await expect(page.locator("#ink-source p")).toContainText("vil a ge");
  await page.locator("#ink-edit").click();
  await page.locator("#ink-revision").fill(answer);
  await page.getByRole("button", { name: "再判定" }).click();
  await expect(page.locator(".pen-solution mark")).toHaveCount(0);
  await expect(page.locator(".pen-solution")).toContainText(answer);
  await page.locator("#ink-next").click();
  await write(page, "cat");
  await expect(page.locator(".ink-missing")).toHaveText("into");
  await expect(page.locator("#ink-advice")).toContainText("「into」");
  await expect(page.locator("#correctness")).toHaveValue("incorrect");
  await page.locator("#ink-change").click();
  await page.locator("[data-pen-grade=correct]").click();
  expect((await attempts(page)).map((a) => a.correctness)).toEqual([
    "correct",
    "correct",
  ]);
});

test("英文の一文字違いは本人が確認するまで正解にせず、二語の抜けは分けて案内", async ({
  page,
}) => {
  await page.addInitScript(() => {
    window.Worker = class {
      postMessage({ id, prepare }) {
        if (prepare) return;
        const text =
          id === 1
            ? "She saw a beautifnl garden"
            : "They left the shop befere sunset";
        const row = [
          { text, mean: 0.85, min: 0.36 },
          { text, mean: 0.8, min: 0.25 },
        ];
        queueMicrotask(() => this.onmessage({ data: { id, lines: [row] } }));
      }
      terminate() {}
    };
  });
  await setup(
    page,
    [
      ["She saw a beautiful garden.", "彼女は美しい庭を見た。"],
      [
        "They left the shop two hours before sunset.",
        "彼らは日没の2時間前に店を出た。",
      ],
    ],
    "ja-en",
    "sentence",
  );
  await write(page, "cat");
  await expect(page.locator("#correctness")).toHaveValue("unknown");
  await expect(page.locator("#ink-alternative")).toContainText(
    "beautifnl → beautiful",
  );
  await page.locator("#ink-alternative").click();
  await expect(page.locator("#correctness")).toHaveValue("correct");
  await page.locator("#ink-next").click();
  await write(page, "book");
  await expect(page.locator("#ink-advice")).toContainText("two hours");
  await expect(page.locator(".ink-missing")).toHaveText(["two", "hours"]);
  await expect(page.locator("#ink-alternative")).toBeHidden();
  await expect(page.locator("#correctness")).toHaveValue("unknown");
});
