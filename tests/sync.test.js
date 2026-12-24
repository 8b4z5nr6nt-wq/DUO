import test from "node:test";
import assert from "node:assert/strict";
import { emptyState } from "../src/core.js";
import {
  localLibrary,
  mergeLibraries,
  localChanges,
  checkedLibrary,
} from "../src/sync-model.js";

const sample = {
  kind: "word",
  number: 1,
  en: "fictional",
  ja: "架空の",
  favorite: true,
};
const create = () => ({
  current: { ...emptyState(), items: [sample], activeStudy: { step: 10 } },
  "subject:geography": { ...emptyState(), items: [sample] },
  "subject:history": {
    cards: [{ deck: "general", number: 1, question: "架空", answer: "例" }],
    ratings: { "general:1": 2 },
  },
  "subject:ja": {
    cards: [{ deck: "modern", number: 1, question: "架空", answer: "例" }],
    ratings: { "modern:1": 2 },
    cardCounts: { "modern:1": { correct: 1, total: 1 } },
    activeSession: { started: 123 },
  },
  "sync:account": { token: "sensitive" },
  library: { tests: [], goal: 100 },
});
const session = (id, n) => ({
  id,
  started: 1,
  direction: "en-ja",
  attempts: Array.from({ length: n }, () => ({
    ...sample,
    section: 1,
    correctness: "correct",
    answer: "",
    correctAnswer: "",
    prompt: "",
    at: 1,
    hints: 0,
    rating: 2,
  })),
});
test("同期形式は4教科の内容を保ち端末固有のログインと中断情報を含まない", () => {
  const snapshot = create(),
    a = localLibrary(snapshot);
  assert.equal(Object.keys(a.subjects).length, 4);
  assert.doesNotMatch(JSON.stringify(a), /sensitive|activeSession|activeStudy/);
  assert.deepEqual(checkedLibrary(a), a);
  assert.deepEqual(mergeLibraries(a, a, a), a);
  const b = structuredClone(a);
  b.subjects.en.sessions.push(session("a", 1));
  b.subjects.ja.cards[0].favorite = true;
  const changes = localChanges(snapshot, a, b);
  assert.equal(changes.current.activeStudy.step, 10);
  assert.equal(changes["subject:ja"].activeSession.started, 123);
  assert.equal(changes["subject:ja"].cards[0].favorite, true);
  assert.throws(() => checkedLibrary({ ...a, subjects: { en: {} } }));
});
test("初回は両端末の履歴と星をまとめ、同じ履歴は進んだ方を一度だけ残す", () => {
  const a = localLibrary(create()),
    b = localLibrary(create());
  a.subjects.en.sessions.push(session("first", 1), session("common", 3));
  b.subjects.en.sessions.push(session("second", 2), session("common", 1));
  a.subjects.en.items[0].favorite = false;
  b.subjects.en.items.push({ ...sample, number: 2 });
  const merged = mergeLibraries(a, b);
  assert.equal(merged.subjects.en.items[0].favorite, true);
  assert.equal(merged.subjects.en.items.length, 2);
  assert.equal(
    merged.subjects.en.sessions.flatMap((s) => s.attempts).length,
    6,
  );
  assert.deepEqual(mergeLibraries(merged, merged, merged), merged);
});
test("前回からの削除・星の解除・別の端末での編集・予定を反映する", () => {
  const base = localLibrary(create()),
    a = structuredClone(base),
    b = structuredClone(base);
  a.subjects.en.items[0].favorite = false;
  b.subjects.en.items[0].ja = "創作の";
  b.subjects.geography.items = [];
  b.preferences.goal = 47;
  const merged = mergeLibraries(a, b, base);
  assert.equal(merged.subjects.en.items[0].favorite, false);
  assert.equal(merged.subjects.en.items[0].ja, "創作の");
  assert.equal(merged.subjects.geography.items.length, 0);
  assert.equal(merged.preferences.goal, 47);
  a.subjects.en.items[0].ja = "架空の話";
  assert.throws(() => mergeLibraries(a, b, base), { name: "SyncConflict" });
  assert.equal(
    mergeLibraries(a, b, base, "local").subjects.en.items[0].ja,
    "架空の話",
  );
  assert.equal(
    mergeLibraries(a, b, base, "cloud").subjects.en.items[0].ja,
    "創作の",
  );
});

test("新端末の初期予定をクラウドで削除済みの予定に混ぜない", () => {
  const remote = localLibrary(create()),
    local = structuredClone(remote);
  local.preferences.tests.push({
    id: "initial",
    title: "例",
    date: "",
    course: "en",
    type: "weekly",
    kind: "word",
    from: 1,
    to: 2,
  });
  assert.deepEqual(
    mergeLibraries(local, remote, null, undefined, true).preferences.tests,
    [],
  );
  assert.equal(mergeLibraries(local, remote).preferences.tests.length, 1);
});
test("国語の同じ回答数を通信のやり直しで重複加算しない", () => {
  const base = localLibrary(create()),
    saved = structuredClone(base);
  saved.subjects.ja.cardCounts["modern:1"] = { correct: 2, total: 2 };
  assert.deepEqual(mergeLibraries(saved, structuredClone(saved), base), saved);
  const local = structuredClone(base);
  local.subjects.ja.cardCounts["modern:1"] = { correct: 1, total: 2 };
  assert.deepEqual(
    mergeLibraries(local, saved, base).subjects.ja.cardCounts["modern:1"],
    { correct: 2, total: 3 },
  );
});
