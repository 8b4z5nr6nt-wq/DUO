import { test } from "node:test";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import { questionsFor } from "../src/translation-questions.js";
import {
  mergeTen,
  readTen,
  recordTen,
  tenDate,
  untilTenReset,
} from "../src/translation-history.js";
import { exportLibrary, importPlan } from "../src/library-transfer.js";
import { localLibrary, mergeLibraries } from "../src/sync-model.js";

const reset = Date.parse("2026-12-31T21:00:00Z");
const date = "2027-01-01";
const empty = { tests: [], goal: 100 };

test("日本時間6時ちょうどに年をまたいで切り替わる", () => {
  assert.equal(tenDate(reset - 1), "2026-12-31");
  assert.equal(untilTenReset(reset - 1), 1);
  assert.equal(tenDate(reset), date);
  assert.equal(untilTenReset(reset), 86400000);
  assert.equal(tenDate(reset + 18 * 3600000), date);
  assert.equal(recordTen(empty, "2026-12-31", 0, 1, reset), null);
});

test("毎日異なる10問と重複しない4択、正解、DUOの語彙と文法を再現できる", () => {
  // History stores the choice index, so a different edition must retain
  // the previous date-to-question mapping for all past study days.
  const edition = createHash("sha256");
  const sentences = new Set(),
    tags = new Set(),
    patterns = new Set(),
    positions = new Set();
  for (let i = 0; i < 365; i++) {
    const d = tenDate(reset + i * 86400000);
    const items = questionsFor(d);
    edition.update(JSON.stringify(items));
    assert.equal(items.length, 10);
    assert.deepEqual(questionsFor(d), items);
    for (const q of items) {
      assert.equal(q.choices.length, 4);
      assert.equal(new Set(q.choices).size, 4);
      assert.ok(q.choices[q.correct]);
      assert.ok(q.grammar && q.hint && q.number > 0 && q.number <= 2569);
      assert.ok(q.words.length);
      assert.doesNotMatch(
        [q.english, ...q.choices].join(" "),
        /undefined|\[|\]|\{|\}|[。？]{2}/,
      );
      assert.match(q.english, /[.?]$/);
      assert.ok(!sentences.has(q.english), q.english);
      sentences.add(q.english);
      patterns.add(q.grammar);
      positions.add(q.correct);
      let end = 0;
      for (const w of q.words) {
        assert.ok(
          w.offset >= end && w.meaning && w.number > 0 && w.number <= 2569,
        );
        end = w.offset + w.form.length;
        assert.equal(q.english.slice(w.offset, end), w.form);
        tags.add(w.number);
      }
    }
  }
  assert.equal(positions.size, 4);
  assert.ok(tags.size >= 170 && patterns.size >= 49);
  assert.equal(
    edition.digest("hex"),
    "9d70e6076f99be82a42241684d8c3fdef43a776a9ca49de689b87700618c5101",
  );
});

test("1問1回答を守り、10問が終わると翌朝まで追加できない", () => {
  let state = empty;
  for (let i = 0; i < 10; i++) {
    assert.equal(recordTen(state, date, i, 4, reset), null);
    assert.equal(recordTen(state, date, i + 1, 2, reset), null);
    state = recordTen(state, date, i, i % 4, reset + i);
    assert.equal(recordTen(state, date, i, 1, reset + i), null);
  }
  assert.equal(state.translations[date].length, 10);
  assert.equal(recordTen(state, date, 10, 0, reset + 30000), null);
  assert.deepEqual(readTen(state.translations), state.translations);
  assert.ok(recordTen(state, "2027-01-02", 0, 2, reset + 86400000));
  assert.deepEqual(empty, { tests: [], goal: 100 });
  for (const raw of [
    null,
    [],
    { [date]: [] },
    { [date]: [...state.translations[date], state.translations[date][0]] },
    { [date]: [{ at: reset, choice: -1 }] },
    { [date]: [{ at: reset - 1, choice: 0 }] },
  ]) {
    assert.throws(() => readTen(raw), /今日の10問/);
  }
});

test("既存の設定を維持して復元し、2端末で重なった回答は早い方を1件だけ残す", () => {
  const first = recordTen(empty, date, 0, 2, reset + 5);
  const later = recordTen(
    recordTen(empty, date, 0, 0, reset + 10),
    date,
    1,
    3,
    reset + 20,
  );
  const other = recordTen(later, "2027-01-02", 0, 0, reset + 86400000);
  const merged = mergeTen(first.translations, other.translations);
  assert.deepEqual(merged, mergeTen(other.translations, first.translations));
  assert.deepEqual(
    merged[date].map((a) => a.choice),
    [2, 3],
  );
  const backup = exportLibrary({}, other);
  const restored = importPlan(backup, { library: { ...first, goal: 80 } })
    .changes.library;
  assert.equal(restored.goal, 80);
  assert.deepEqual(restored.translations, merged);
  const local = localLibrary({ library: first }),
    remote = localLibrary({ library: other });
  assert.deepEqual(
    mergeLibraries(local, remote, localLibrary({ library: empty })).preferences
      .translations,
    merged,
  );
  assert.deepEqual(
    mergeLibraries(remote, local).preferences.translations,
    merged,
  );
  backup.preferences.translations[date][0].choice = 6;
  assert.throws(() => importPlan(backup, {}), /今日の10問/);
});
