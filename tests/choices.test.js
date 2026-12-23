import test from "node:test";
import assert from "node:assert/strict";
import { choiceAnswers, canOfferChoices, defaults } from "../src/core.js";

function word(en, ja, extra = {}) {
  return { kind: "word", en, ja, ...extra };
}

function checkChoices(direction, target, similar, distant) {
  const field = direction === "en-ja" ? "ja" : "en";
  const expected = [target, ...similar].map((x) => x[field]).sort();
  const pool = [target, ...distant, ...similar];
  for (let attempt = 0; attempt < 10; attempt++) {
    assert.deepEqual(
      choiceAnswers(target, pool, direction, defaults).sort(),
      expected,
    );
  }
}

test("日英では似たつづりの動詞を優先する", () => {
  checkChoices(
    "ja-en",
    word("predict", "予測する"),
    [
      word("protect", "守る"),
      word("prevent", "防ぐ"),
      word("project", "投影する"),
    ],
    [word("table", "机"), word("red", "赤い"), word("go", "行く")],
  );
});

test("熟語では同じ動詞から始まる熟語を優先する", () => {
  checkChoices(
    "ja-en",
    word("look into", "調べる"),
    [
      word("look up", "見上げる"),
      word("look after", "世話をする"),
      word("look for", "探す"),
    ],
    [
      word("cook", "料理する"),
      word("book", "予約する"),
      word("need", "必要とする"),
    ],
  );
});

test("英日では品詞欄がなくても頻度の表現をまとめる", () => {
  checkChoices(
    "en-ja",
    word("often", "よく"),
    [
      word("sometimes", "時々"),
      word("always", "いつも"),
      word("rarely", "めったに…ない"),
    ],
    [word("bridge", "橋"), word("cross", "渡る"), word("sky", "空")],
  );
});

test("例文は共通する語や文型、長さを優先する", () => {
  const sentence = (en, ja) => ({ kind: "sentence", en, ja });
  const similar = [
    sentence("Do you like tea?", "お茶は好きですか？"),
    sentence("Do you like cats?", "猫は好きですか？"),
    sentence("Do you like music?", "音楽は好きですか？"),
  ];
  for (const direction of ["ja-en", "en-ja"]) {
    checkChoices(
      direction,
      sentence("Do you like dogs?", "犬は好きですか？"),
      similar,
      [sentence("Stop!", "止まれ！"), sentence("It was dark.", "暗かった。")],
    );
  }
});

test("別解・補足語義・同じ問題文を除き、開始判定と出題で同じ候補を使う", () => {
  const target = word("fall", "秋", {
    aliasesEn: ["autumn"],
    duoMeanings: "秋／落下・転落",
  });
  const items = [
    target,
    word("AUTUMN", "秋季"),
    word("fall", "落ちる"),
    word("drop", "落下"),
    word("autumn season", "秋"),
    word("spring", "春"),
    word("winter", "冬"),
  ];
  for (const d of ["en-ja", "ja-en"]) {
    assert.equal(canOfferChoices([target], items, d, defaults), false);
    assert.deepEqual(choiceAnswers(target, items, d, defaults), []);
    const enough = [...items, word("summer", "夏")];
    assert.equal(canOfferChoices([target], enough, d, defaults), true);
    checkChoices(d, target, enough.slice(-3), items.slice(1, -2));
  }
});
