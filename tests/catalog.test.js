import test from "node:test";
import assert from "node:assert/strict";
import { buildCatalog, findRows } from "../src/catalog-model.js";
import { readSubjectCards } from "../src/card-model.js";

const word = {
  number: 2,
  section: 10,
  kind: "word",
  en: "Don't",
  ja: "するな",
  favorite: true,
  etymology: "do not",
};
const phrase = {
  number: 2,
  section: 2,
  kind: "sentence",
  en: "Don't leave!",
  ja: "行かないで",
};
const snapshot = {
  current: {
    items: [word, phrase, { ...word, number: 20, favorite: false }],
    records: { "word:2:en-ja": { attempts: 5, mistakes: 0, rating: 2 } },
  },
  "subject:history": {
    cards: [{ number: 2, deck: "general", question: "問題", answer: "答え" }],
    ratings: { "general:2": 0 },
  },
};
const search = (query, opts = {}) =>
  findRows(buildCatalog(snapshot), {
    query,
    filter: "all",
    type: "all",
    group: "",
    ...opts,
  });

test("教材の種類と教科をまたいだ同じ番号を区別して検索する", () => {
  assert.deepEqual(
    search("＃２").matches.map((row) => row.key),
    ["en/sentence:2", "en/word:2", "history/general:2"],
  );
  assert.equal(search("＃２〜１９　ＤＯＮ’Ｔ not").matches.length, 1);
  assert.equal(search("#002-020 するな").matches.length, 2);
  assert.equal(search("行かないで", { type: "word" }).matches.length, 0);
  assert.equal(search("答え", { filter: "weak" }).matches[0].cid, "history");
});
test("全教材を種類と番号で並べ、星と段階別の件数を全体から計算する", () => {
  const result = search("", { filter: "favorite" });
  assert.deepEqual(
    result.matches.map((r) => r.key),
    ["en/word:2"],
  );
  assert.equal(result.counts.find(([key]) => key === "done")[2], 1);
  assert.equal(result.counts.find(([key]) => key === "new")[2], 2);
  const withGaps = {
    current: { items: [word, { ...word, number: 500, section: 1 }, phrase] },
  };
  assert.deepEqual(
    buildCatalog(withGaps).map((r) => r.key),
    ["en/sentence:2", "en/word:2", "en/word:500"],
  );
});
test("国語・歴史のカードを復元してもお気に入りを保持する", () => {
  for (const subject of ["ja", "history"]) {
    const data = {
      format: "history-backup",
      version: 1,
      subject,
      cards: [
        {
          number: 1,
          deck: subject === "ja" ? "modern" : "general",
          question: "問い",
          answer: "答え",
          favorite: true,
        },
      ],
    };
    assert.equal(readSubjectCards(data, subject, true)[0].favorite, true);
  }
});

test("正答率50%未満は未学習とちょうど50%を除く", () => {
  const state = {
    current: {
      items: [phrase, word, { ...word, number: 3 }],
      records: {
        "word:2:en-ja": { attempts: 3, mistakes: 2 },
        "sentence:2:en-ja": { attempts: 2, mistakes: 1 },
      },
    },
  };
  const result = findRows(buildCatalog(state), {
    query: "",
    filter: "low",
    type: "all",
  });
  assert.deepEqual(
    result.matches.map((r) => r.key),
    ["en/word:2"],
  );
});
