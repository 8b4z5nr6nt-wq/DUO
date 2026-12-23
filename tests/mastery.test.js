import test from "node:test";
import assert from "node:assert/strict";
import {
  level,
  levelLabel,
  masteryIndex,
  priorityOrder,
  tally,
} from "../src/mastery.js";
import { exportLibrary, importPlan } from "../src/library-transfer.js";

test("習得度は未学習から正解のたびに上がり5で止まる。不正解でも下がらない", () => {
  let stats;
  assert.equal(levelLabel(stats), "未学習");
  stats = tally(stats, false);
  assert.equal(level(stats), 0);
  assert.notEqual(levelLabel(stats), "未学習");
  for (let i = 1; i <= 7; i++) {
    stats = tally(stats, true);
    assert.equal(level(stats), Math.min(i, 5));
    assert.equal(level(tally(stats, false)), level(stats));
  }
  assert.deepEqual(stats, { correct: 7, total: 8 });
});

test("英日・日英・再挑戦を合算し、保留・誤答は加点しない。カードは自己評価で判定", () => {
  const attempt = (correctness, rating = 2, inputMode = "text") => ({
    kind: "word",
    number: 1,
    correctness,
    rating,
    inputMode,
  });
  const state = {
    records: { "word:1:en-ja": {}, "word:1:ja-en": {} },
    sessions: [
      {
        direction: "en-ja",
        attempts: [
          attempt("incorrect"),
          attempt("unknown", 2, "handwriting"),
          attempt("correct", 1, "choice"),
          attempt("unknown", 2, "card"),
        ],
      },
      {
        direction: "ja-en",
        attempts: [
          attempt("unknown", 1, "card"),
          attempt("skip"),
          attempt("timeout"),
          { ...attempt("correct"), retry: true },
        ],
      },
    ],
  };
  assert.deepEqual(masteryIndex(state).get("word:1"), { correct: 3, total: 7 });
  assert.equal(masteryIndex(state).has("sentence:1"), false);
});

test("正答率の低い問題の先頭確率は約54.5%。抽選は重複せず未学習は中間", () => {
  const ids = ["weak", "good"];
  const stats = new Map([
    ["weak", { correct: 0, total: 5 }],
    ["good", { correct: 5, total: 5 }],
  ]);
  let first = 0;
  for (let i = 0; i < 100; i++)
    for (let j = 0; j < 100; j++) {
      const queue = priorityOrder(
        ids,
        stats,
        (id) => id,
        (id) => ((id === "weak" ? i : j) + 0.5) / 100,
      );
      if (queue[0] === "weak") first++;
      assert.notEqual(queue[0], queue[1]);
    }
  assert.ok(first > 5400 && first < 5500);
  assert.deepEqual(
    priorityOrder(
      ["good", "new", "weak"],
      stats,
      (id) => id,
      () => 0.5,
    ),
    ["weak", "new", "good"],
  );
  assert.deepEqual(ids, ["weak", "good"]);
});

test("国語の習得度が全教科バックアップで保持され、不正な正解数を拒否する", () => {
  const state = {
    cards: [{ deck: "modern", number: 1, question: "Q", answer: "A" }],
    ratings: { "modern:1": 0 },
    cardCounts: { "modern:1": { correct: 4, total: 6 } },
  };
  const raw = exportLibrary({ "subject:ja": state }, { goal: 10, tests: [] });
  const restored = importPlan(raw, {}).changes["subject:ja"];
  assert.equal(level(masteryIndex(restored).get("modern:1")), 4);
  raw.subjects.ja.cardCounts["modern:1"].correct = 7;
  assert.throws(() => importPlan(raw, {}), /正解数/);
});
