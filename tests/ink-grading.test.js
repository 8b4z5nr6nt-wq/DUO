import test from "node:test";
import assert from "node:assert/strict";
import { defaults } from "../src/core.js";
import { gradeInk, matchesInk } from "../src/ink-grading.js";
import {
  decodeLine,
  englishRuns,
  rasterizeLine,
  writingLines,
} from "../src/ink-recognition.js";

const word = {
  kind: "word",
  en: "respect...",
  ja: "…を尊重する",
  aliasesEn: ["honor"],
  aliasesJa: ["重んじる"],
  duoMeanings: "尊敬する、敬う",
};
const reading = (text, mean = 0.98, min = 0.96) => ({ text, mean, min });
const same = (text) => [reading(text), reading(text)];

test("手書きは見出しの省略記号・任意部分、登録別解と複数の日本語訳に対応する", () => {
  for (const answer of ["respect", "Respect", "HONOR", "ｒｅｓｐｅｃｔ"])
    assert.equal(matchesInk(answer, word, "ja-en", defaults), true);
  for (const answer of ["尊重する", "重んじる", "敬う", "尊敬する"])
    assert.equal(matchesInk(answer, word, "en-ja", defaults), true);
  for (const wrong of ["respecc", "respec", "", "respectful"])
    assert.equal(matchesInk(wrong, word, "ja-en", defaults), false);
  for (const [en, expected] of [
    ["turn out (to be)...", "turn out"],
    ["turn out (to be)...", "turn out to be"],
    ["keep [bear] ... in mind", "bear in mind"],
    ["put ... on", "put on"],
    ["lean¹(...)", "lean"],
  ])
    assert.equal(
      matchesInk(expected, { kind: "word", en }, "ja-en", defaults),
      true,
    );
  assert.equal(matchesInk("res pect", word, "ja-en", defaults), true);
  assert.equal(
    matchesInk("res pect", word, "ja-en", { ...defaults, ignoreSpaces: false }),
    false,
  );
  assert.equal(
    matchesInk("RESPECT", word, "ja-en", { ...defaults, ignoreCase: false }),
    false,
  );
});

test("例文の一部だけは正解にせず、複数行をつないで判定する", () => {
  const item = {
    kind: "sentence",
    en: "We read books.",
    ja: "私たちは、読書します。",
  };
  assert.equal(matchesInk("読書します。", item, "en-ja", defaults), false);
  assert.equal(
    gradeInk([same("We read"), same("books")], item, "ja-en", defaults).grade,
    "correct",
  );
  assert.equal(
    gradeInk(
      [same("私たちは、"), same("読書します。")],
      item,
      "en-ja",
      defaults,
    ).grade,
    "correct",
  );
  assert.equal(
    gradeInk([same("We read"), same("news")], item, "ja-en", defaults).grade,
    "incorrect",
  );
});

test("読み取り候補が食い違う場合・一部が弱い場合・記号だけは正誤を決めない", () => {
  for (const variants of [
    [],
    null,
    [same("—")],
    [[reading("honor"), reading("honour")]],
    [[reading("cat", 0.52, 0.2), reading("cat", 0.66, 0.45)]],
    [same("respect"), same("")],
  ])
    assert.equal(gradeInk(variants, word, "ja-en", defaults).grade, "unknown");
  assert.equal(
    gradeInk([same("disrespect")], word, "ja-en", defaults).grade,
    "incorrect",
  );
});

test("文字列の復号は同一フレームの重複を抑え、連続する同じ綴りと空白を残す", () => {
  const frames = [1, 1, 2, 2, 0, 2, 3, 0, 4, 1];
  const data = Float32Array.from(
    frames.flatMap((k) => [0, 1, 2, 3, 4].map((i) => Number(i === k))),
  );
  assert.deepEqual(decodeLine(data, ["", "b", "o", "k", " "]), {
    text: "book b",
    mean: 1,
    min: 1,
  });
});

test("行を上下順に整列し、あとから加えた点を対応する行に含める", () => {
  const stroke = (x, y, h) => [
    { x, y },
    { x, y: y + h },
  ];
  const lines = writingLines({
    width: 1000,
    height: 500,
    strokes: [
      stroke(0.2, 0.5, 0.12),
      stroke(0.4, 0.12, 0.13),
      stroke(0.4, 0.08, 0),
    ],
  });
  assert.equal(lines.length, 2);
  assert.equal(lines[0].strokes.length, 2);
  for (const variant of [0, 1]) {
    const { data, width } = rasterizeLine(lines[0], variant);
    assert.equal(data.length, width * 48 * 3);
    assert.ok(data.includes(-1));
    assert.ok(data.every((value) => value >= -1 && value <= 1));
  }
});

test("3回のうち2回が一致した行を採用し、行内の別々の読み違いは単語ごとに比較する", () => {
  const item = { kind: "sentence", en: "A book can fit in my bag." };
  const lines = [
    [
      reading("A hook can"),
      reading("A book can", 0.96),
      reading("A book can", 0.94),
    ],
    [
      reading("frt in my bag."),
      reading("fit in my bog."),
      reading("fit in me bag."),
    ],
  ];
  assert.deepEqual(gradeInk(lines, item, "ja-en", defaults), {
    text: item.en,
    grade: "correct",
  });
  const other = gradeInk(
    lines,
    { ...item, en: "This is something else." },
    "ja-en",
    defaults,
  );
  assert.equal(other.text, item.en);
  assert.equal(other.grade, "incorrect");
  assert.equal(
    gradeInk(
      [[reading("山"), reading("川"), reading("川")]],
      { kind: "word", ja: "川" },
      "en-ja",
      defaults,
    ).grade,
    "correct",
  );
});

test("似た綴りは推測で正解にせず、実際に読めた別候補のみ提示する", () => {
  const item = { kind: "sentence", en: "We fit in." };
  const partial = reading("We frt in.", 0.96, 0.72);
  const weak = gradeInk([[partial, partial]], item, "ja-en", defaults);
  assert.equal(weak.grade, "unknown");
  assert.equal(weak.alternative, undefined);
  const option = gradeInk(
    [[partial, partial, reading("We fit in.")]],
    item,
    "ja-en",
    defaults,
  );
  assert.equal(option.grade, "unknown");
  assert.deepEqual(option.alternative, {
    from: "frt",
    to: "fit",
    text: "We fit in.",
  });
  assert.equal(
    gradeInk([same("We frt in.")], item, "ja-en", defaults).grade,
    "incorrect",
  );
});

test("別の例文に近い長文は読み取りが一部揺れても区別し、別解や曖昧な候補に注意する", () => {
  const item = {
    kind: "sentence",
    number: 2,
    en: "Our class starts at eight and ends at noon.",
  };
  const other = {
    kind: "sentence",
    number: 1,
    en: "Three notebooks and a pencil will fit in my backpack.",
  };
  const lines = [
    same("Three notebooks and a pencil"),
    [
      reading("will frt in my backpack.", 0.89, 0.27),
      reading("will fit in my backpack.", 0.86, 0.32),
    ],
  ];
  const grade = (data, question = item, rows = lines) =>
    gradeInk(rows, question, "ja-en", defaults, data);
  const mismatch = grade([item, other]);
  assert.equal(mismatch.grade, "incorrect");
  assert.equal(mismatch.nearbyNumber, 1);
  assert.equal(
    grade([item, other, { ...other, number: 3 }]).nearbyNumber,
    undefined,
  );
  assert.equal(
    grade([item, other], { ...item, aliasesEn: [other.en] }).grade,
    "unknown",
  );
  assert.equal(
    grade([item, other], item, [...lines, same("—")]).grade,
    "unknown",
  );
  assert.equal(
    grade([item, other], item, [
      lines[0],
      [reading("will fit"), reading("unrelated")],
    ]).grade,
    "unknown",
  );
});

test("複数行の途中で単語が分断されても、その後の一致した語を誤りにしない", () => {
  const item = {
    kind: "sentence",
    en: "A beautiful garden is near our quiet little neighborhood.",
  };
  const lines = [
    same("A beautifnl garden is nearour"),
    same("qu i et little ne igh b o u d"),
  ];
  const result = gradeInk(lines, item, "ja-en", defaults);
  assert.equal(result.grade, "unknown");
  assert.deepEqual(result.review.indices, [1, 8]);
  assert.deepEqual(result.review.missing, []);
});

test("英文の綴りの投票は正解文に依存せず、異なる位置の脱字と余分な空白を扱う", () => {
  const item = { kind: "sentence", en: "The train is almost here" };
  const lines = [
    [
      reading("The tran is almost here"),
      reading("The train is al most here"),
      reading("The train is almost ther"),
    ],
  ];
  const result = gradeInk(lines, item, "ja-en", defaults);
  assert.equal(result.text, item.en);
  assert.equal(result.grade, "correct");
  assert.equal(
    gradeInk(
      lines,
      { ...item, en: "The rain is almost here" },
      "ja-en",
      defaults,
    ).text,
    item.en,
  );
});

test("抜けた語の判定には前後の一致と複数の読み取りが必要", () => {
  const item = { kind: "sentence", en: "The blue cups fit into a small box." };
  const one = reading("The blue cups fit a small box.", 0.87, 0.23);
  const result = gradeInk([[one, one]], item, "ja-en", defaults);
  assert.deepEqual(result.review.missing, [4]);
  assert.equal(result.grade, "incorrect");
  assert.equal(
    gradeInk([[one, reading(item.en, 0.8, 0.36)]], item, "ja-en", defaults)
      .grade,
    "unknown",
  );
  assert.deepEqual(
    gradeInk(
      [same("The blue cups fit"), same("a small box.")],
      item,
      "ja-en",
      defaults,
    ).review.missing,
    [],
  );
});

test("長い行の1文字の信頼度が低くても、信頼度の高い2回で全文一致なら正解", () => {
  const item = { kind: "sentence", en: "The little bird is sleeping." };
  const exact = reading(item.en, 0.92, 0.12);
  assert.equal(
    gradeInk([[exact, exact]], item, "ja-en", defaults).grade,
    "correct",
  );
  assert.equal(
    gradeInk([[exact, reading(item.en, 0.68, 0.1)]], item, "ja-en", defaults)
      .grade,
    "unknown",
  );
});

test("再読は筆跡を切らない空白で区切り、短い語は単独にしない", () => {
  const strokes = [
    [0, 10],
    [23, 62],
    [74, 122],
    [81, 100],
  ].map(([left, right]) => ({ left, right, top: 0, bottom: 10 }));
  const line = { left: 0, width: 122, height: 10, strokes };
  const runs = englishRuns(line);
  assert.deepEqual(
    runs.map((r) => r.strokes),
    [strokes.slice(0, 2), strokes.slice(2)],
  );
  strokes.push({ left: 0, right: 122, top: 0, bottom: 10 });
  assert.deepEqual(englishRuns(line), [line]);
});

test("区切って再読した行の隣の語に誤読があっても、一語だけ修正候補を示す", () => {
  const item = { kind: "sentence", en: "We reached a beautiful village." };
  const lines = [
    same("We reached a"),
    [...same("beautifnl village."), reading("beautiful vlllage.", 0.87, 0.2)],
  ];
  const result = gradeInk(lines, item, "ja-en", defaults);
  assert.equal(result.grade, "unknown");
  assert.deepEqual(result.review.indices, [3]);
  assert.deepEqual(result.alternative, {
    from: "beautifnl",
    to: "beautiful",
    text: item.en,
  });
  assert.equal(
    gradeInk(
      lines,
      { ...item, en: "We reached a beautiful river." },
      "ja-en",
      defaults,
    ).alternative,
    undefined,
  );
});

test("読みが2対2に割れたときや抜けたように見える行が不鮮明なときは保留する", () => {
  const item = { kind: "sentence", en: "The birds flew into the room today." };
  const missing = "The birds flew the room today.";
  const tied = gradeInk(
    [[...same(missing), ...same(item.en)]],
    item,
    "ja-en",
    defaults,
  );
  assert.equal(tied.grade, "unknown");
  assert.deepEqual(tied.review.missing, []);
  const weak = reading("flew the room today.", 0.62, 0.08);
  const split = gradeInk(
    [same("The birds"), [weak, weak]],
    item,
    "ja-en",
    defaults,
  );
  assert.equal(split.grade, "unknown");
  assert.deepEqual(split.review.missing, []);
});

test("英語の読み直しでは同じ語を複数回読めた場合だけ、弱い一文字を教材語彙と照合する", () => {
  const item = {
    kind: "sentence",
    en: "They walked through a beautiful garden.",
  };
  const items = [
    item,
    ...Array.from({ length: 100 }, (_, i) => ({
      en: "plant" + String.fromCharCode(97 + (i % 26), 97 + Math.floor(i / 26)),
    })),
  ];
  const scan = (word, score) => {
    const text = "They walked through a " + word + " garden.";
    const confidence = Array(text.length).fill(0.96);
    confidence[text.indexOf(word) + 7] = score;
    return { ...reading(text, 0.93, score), confidence };
  };
  const weak = scan("beautifnl", 0.48),
    clear = scan("beautiful", 0.76);
  const grade = (row, all = items) =>
    gradeInk([row], item, "ja-en", defaults, all);
  const row = [weak, weak, weak, clear, clear];
  assert.equal(grade(row).grade, "correct");
  assert.equal(grade([weak, weak, weak, clear]).grade, "unknown");
  assert.notEqual(
    grade([scan("beautifnl", 0.97), weak, weak, clear, clear]).grade,
    "correct",
  );
  assert.notEqual(grade(row, [...items, { en: "beautifnl" }]).grade, "correct");
  assert.equal(
    gradeInk(
      [row],
      { ...item, en: "They walked through a quiet garden." },
      "ja-en",
      defaults,
      items,
    ).text,
    item.en,
  );
});

test("単語の前後を読み違えた場合も抜けた可能性を示し、断定は避ける", () => {
  const item = {
    kind: "sentence",
    en: "We should go for it before the sun sets.",
  };
  const weak = (text) => [reading(text, 0.85, 0.25), reading(text, 0.8, 0.27)];
  const r = gradeInk(
    [weak("We should go"), weak("befare the sun sets")],
    item,
    "ja-en",
    defaults,
  );
  assert.equal(r.grade, "unknown");
  assert.deepEqual(r.review.possible, [3, 4]);
  assert.deepEqual(r.review.missing, []);
  assert.equal(r.suggestion, undefined);
  const near = gradeInk(
    [weak("We should go for it befare the sun sets")],
    item,
    "ja-en",
    defaults,
  );
  assert.equal(near.grade, "unknown");
  assert.deepEqual(near.suggestion, [{ from: "befare", to: "before" }]);
});
