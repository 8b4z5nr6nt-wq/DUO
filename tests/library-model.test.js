import test from "node:test";
import assert from "node:assert/strict";
import {
  seedCalendar,
  upcoming,
  checkTest,
  readiness,
  remainingDays,
  historyRows,
} from "../src/library-model.js";
const [first] = seedCalendar(new Date(2026, 11, 1));
test("直近のテストを種類別・当日を含めて選び、日付のない考査は未登録", () => {
  const tests = [
    { ...first, date: "2026-12-05" },
    { ...first, id: "second", date: "2026-12-06" },
    { ...first, id: "exam", type: "proficiency", date: "" },
  ];
  assert.equal(upcoming(tests, "weekly", "2026-12-05").id, first.id);
  assert.equal(upcoming(tests, "weekly", "2026-12-06").id, "second");
  assert.equal(upcoming(tests, "proficiency", "2026-12-05"), undefined);
  assert.equal(remainingDays("2026-12-06", "2026-12-05"), 1);
  assert.throws(() => checkTest({ ...first, date: "2026-02-30" }));
});
test("未登録番号と未評価を含み、評価がない場合は未計測、正解数を方向別に合算", () => {
  const t = { ...first, from: 1, to: 4 },
    s = {
      items: [1, 2, 3].map((number) => ({ kind: "sentence", number })),
      records: {},
    };
  assert.equal(readiness(t, s).percent, null);
  s.records = {
    "sentence:1:en-ja": { rating: 0, updated: 1 },
    "sentence:1:ja-en": { rating: 2, updated: 2 },
    "sentence:2:ja-en": { rating: 1, updated: 2 },
  };
  const r = readiness(t, s);
  assert.deepEqual(
    [r.percent, r.missing, r.assessed, r.weak.length],
    [5, 1, 2, 3],
  );
});
test("履歴は種別間をまとめ、同じ完了セッションを重複表示しない", () => {
  const s = { started: 100, ended: 200, index: 1, totals: [0, 0, 1] };
  const rows = historyRows({
    "subject:ja": { lastSession: s, cardHistory: [s] },
    current: {
      sessions: [
        {
          id: "a",
          started: 10,
          ended: 20,
          attempts: [{ correctness: "unknown" }],
        },
      ],
    },
  });
  assert.equal(rows.length, 2);
  assert.equal(rows[0].course, "ja");
  assert.equal(rows[1].correct, null);
});

test("全教科バックアップは採点・日別履歴・表示・予定を新しい端末に戻せる", async () => {
  const { baseState, exportLibrary, importPlan } =
    await import("../src/library-transfer.js");
  const date = new Date(2026, 11, 5, 10).getTime();
  const snapshot = {
    current: {
      ...baseState("en"),
      settings: { ...baseState("en").settings, goal: 7 },
      items: [
        { kind: "word", number: 1, section: 1, en: "fictional", ja: "架空の" },
      ],
    },
    "subject:ja": {
      cards: [
        { deck: "modern", number: 1, question: "架空の問", answer: "答え" },
      ],
      ratings: { "modern:1": 1 },
      selectedDeck: "modern",
      cardHistory: [
        {
          started: date,
          ended: date + 1000,
          index: 1,
          totals: [0, 1, 0],
          byDay: { "2026-12-05": 1 },
        },
      ],
    },
    "subject:history": {
      cards: [],
      ratings: {},
      attempts: [
        {
          id: "00000000-0000-4000-8000-000000000000",
          number: 9,
          rating: 2,
          at: date,
        },
      ],
    },
  };
  const meta = {
    goal: 25,
    fontSize: "large",
    motion: "reduce",
    scene: "night",
    studyBackground: "plain",
    tests: [first],
  };
  const backup = exportLibrary(snapshot, meta);
  const { changes } = importPlan(backup, {
    library: { seeded: true, goal: 10, tests: [] },
  });
  assert.deepEqual(changes.library, meta);
  assert.equal(changes.current.settings.goal, 7);
  assert.equal(changes["subject:ja"].selectedDeck, "modern");
  assert.deepEqual(
    changes["subject:ja"].cardHistory,
    snapshot["subject:ja"].cardHistory,
  );
  assert.deepEqual(
    changes["subject:history"].attempts,
    snapshot["subject:history"].attempts,
  );
  const merged = importPlan(backup, changes).changes;
  assert.equal(merged.current.items.length, 1);
  assert.equal(merged["subject:history"].attempts.length, 1);
  assert.equal(merged["subject:ja"].cardHistory.length, 1);
});

test("風景設定のない従来のバックアップを読み込み、未知の設定値は拒否する", async () => {
  const { readMeta } = await import("../src/library-transfer.js");
  const prior = { tests: [], goal: 100, fontSize: "large", motion: "system" };
  assert.deepEqual(readMeta(prior), prior);
  assert.throws(() => readMeta({ ...prior, scene: "plain" }), /風景/);
  assert.throws(() => readMeta({ ...prior, studyBackground: "night" }), /風景/);
});

test("教材の一括取り込みは教科ごとに検証し、既存の評価や予定を保つ", async () => {
  const { importPlan } = await import("../src/library-transfer.js");
  const history = { format: "subject-cards", version: 1, subject: "history",
    cards: [{ number: 1, question: "サンプル", answer: "例" }] };
  const english = { format: "duo-materials", version: 1,
    sections: [{ number: 1, sentences: [{ number: 1, en: "Sample.", ja: "例。" }] }] };
  const batch = { format: "subject-materials-collection", version: 1, materials: [english, history] };
  const initial = importPlan(batch, {}).changes;
  initial["subject:history"].ratings["general:1"] = 2;
  const updated = importPlan(batch, initial, { mode: "update" }).changes;
  assert.deepEqual(updated["subject:history"].ratings, { "general:1": 2 });
  assert.equal(updated.current.items.length, 1);
  assert.equal(Object.hasOwn(updated, "library"), false);
  assert.throws(() => importPlan({ ...batch, materials: [english, english] }, {}), /重複/);
  assert.throws(() => importPlan({ ...batch, materials: [english, { ...history, cards: [] }] }, {}), /カード/);
});
