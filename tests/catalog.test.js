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
test("選択したセクションで絞りこみ、他のセクションにも該当件数を表示する", () => {
  const result = search("", { group: "en/セクション 2", filter: "favorite" });
  assert.equal(result.matches.length, 0);
  assert.deepEqual(
    result.groups.map((g) => [g.label, g.count, g.done]).slice(0, 2),
    [
      ["セクション 2", 0, 0],
      ["セクション 10", 1, 1],
    ],
  );
  assert.equal(result.counts.find(([key]) => key === "new")[2], 1);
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
