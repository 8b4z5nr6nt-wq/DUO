import test from "node:test";
import assert from "node:assert/strict";
import { defaults } from "../src/core.js";
import { gradeInk, matchesInk } from "../src/ink-grading.js";
import {
  decodeLine,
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
