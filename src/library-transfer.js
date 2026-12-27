import { readTen, mergeTen } from "./translation-history.js";
import { scenes, studyBackgrounds } from "./scenery.js";
import { emptyState, validateBackup, mergeBackup, parseCSV } from "./core.js";
import { courses, itemId, checkTest } from "./library-model.js";
import { prepareImport } from "./materials.js";
import { parseGeography } from "./geography.js";
import {
  cardLimit,
  readSubjectCards,
  readHistoryBackup,
  historySettings as historySettingsForBackup,
} from "./card-model.js";

export const baseState = (id) =>
  ["en", "geography"].includes(id) ? emptyState() : { cards: [], ratings: {} };
export function readMeta(meta) {
  if (
    !meta ||
    !Array.isArray(meta.tests) ||
    !Number.isInteger(meta.goal) ||
    meta.goal < 1 ||
    meta.goal > 1000
  )
    throw Error("予定・目標の形式を確認してください。");
  const tests = meta.tests.map(checkTest);
  if (new Set(tests.map((t) => t.id)).size !== tests.length)
    throw Error("テストの識別子が重複しています。");
  const fontSize = meta.fontSize ?? "standard",
    motion = meta.motion ?? "system";
  if (
    !["standard", "large"].includes(fontSize) ||
    !["system", "reduce"].includes(motion)
  )
    throw Error("表示設定の値を確認してください。");
  const preferences = { tests, goal: meta.goal, fontSize, motion };
  for (const [key, options] of [["scene", scenes], ["studyBackground", studyBackgrounds]]) {
    if (meta[key] === undefined) continue;
    if (!options.some(([value]) => value === meta[key]))
      throw Error("風景の設定を確認してください。");
    preferences[key] = meta[key];
  }
  if (meta.translations !== undefined) preferences.translations = readTen(meta.translations);
  return preferences;
}
function mergeCards(cards, incoming, replace) {
  const map = new Map(cards.map((i) => [itemId(i), i]));
  for (const i of incoming)
    if (replace || !map.has(itemId(i)))
      map.set(itemId(i), { ...map.get(itemId(i)), ...i });
  return [...map.values()];
}
function checkCardLog(log) {
  if (
    !Array.isArray(log) ||
    log.some(
      (s) =>
        !s ||
        !Number.isFinite(s.started) ||
        !Number.isFinite(s.ended) ||
        s.ended < s.started ||
        !Number.isInteger(s.index) ||
        s.index < 0 ||
        !Array.isArray(s.totals) ||
        s.totals.length !== 3 ||
        s.totals.some((n) => !Number.isInteger(n) || n < 0),
    )
  )
    throw Error("カード履歴の形式を確認してください。");
  return log.map(({ started, ended, index, totals, byDay }) => {
    if (
      byDay !== undefined &&
      (!byDay ||
        typeof byDay !== "object" ||
        Array.isArray(byDay) ||
        Object.entries(byDay).some(
          ([d, n]) =>
            !/^\d{4}-\d\d-\d\d$/.test(d) || !Number.isInteger(n) || n < 0,
        ) ||
        Object.values(byDay).reduce((a, b) => a + b, 0) !== index)
    )
      throw Error("日別の回答数を確認してください。");
    return { started, ended, index, totals, ...(byDay ? { byDay } : {}) };
  });
}
export function exportLibrary(snapshot, meta) {
  const subjects = {};
  for (const [id, { key }] of Object.entries(courses)) {
    if (!snapshot[key]) continue;
    const { _revision, activeStudy, activeSession, ...state } = snapshot[key];
    if (state.cards) {
      const log = [...(state.cardHistory || [])];
      if (
        state.lastSession &&
        !log.some((s) => s.started === state.lastSession.started)
      )
        log.push(state.lastSession);
      state.cardHistory = checkCardLog(log);
      delete state.lastSession;
    }
    subjects[id] = state;
  }
  return {
    format: "duo-library",
    version: 1,
    subjects,
    preferences: readMeta(meta),
  };
}
export function importPlan(
  raw,
  snapshot,
  { course = "en", mode = "add", csv = false } = {},
) {
  const changes = {},
    lines = [];
  if (csv) raw = parseCSV(raw);
  function accept(id, input, backup = false) {
    const { key, name } = courses[id],
      old = snapshot[key] || baseState(id);
    let next,
      added = 0,
      updated = 0,
      skipped = 0;
    if (old.items) {
      if (backup) {
        const valid = validateBackup(input);
        next = mergeBackup(
          snapshot[key] ? old : { ...old, settings: valid.settings },
          valid,
        );
        added = next.items.length - old.items.length;
        skipped = valid.items.length - added;
      } else {
        const plan = prepareImport(
          id === "geography" && input.format === "geography-cards"
            ? parseGeography(input)
            : input,
          old.items,
          mode,
        );
        next = { ...old, items: mergeCards(old.items, plan.items, true) };
        added = plan.added;
        updated = plan.updated;
      }
    } else {
      const inputCards = readSubjectCards(
        {
          ...input,
          format: backup ? "history-backup" : "subject-cards",
          subject: id,
          version: 1,
        },
        id,
        backup,
      );
      const cards = mergeCards(
        old.cards,
        inputCards,
        !backup && mode === "update",
      );
      if (cards.length > cardLimit)
        throw Error("1教科につきカードは10,000件まで登録できます。");
      added = cards.length - old.cards.length;
      if (!backup && mode === "add" && added !== inputCards.length)
        throw Error(
          "登録済みの番号があります。「追加・更新」を選ぶと更新できます。",
        );
      next = { ...old, cards };
      if (backup) {
        skipped = inputCards.length - added;
        const r = input.ratings || {};
        if (
          typeof r !== "object" ||
          Array.isArray(r) ||
          Object.entries(r).some(
            ([k, v]) =>
              !/^(modern|classical|general):[1-9]\d*$/.test(k) ||
              ![0, 1, 2].includes(v),
          )
        )
          throw Error("カード評価の形式を確認してください。");
        next.ratings = { ...r, ...old.ratings };
        if (id === "ja" && input.cardCounts !== undefined) {
          const counts = input.cardCounts;
          if (!counts || typeof counts !== "object" || Array.isArray(counts) ||
              Object.entries(counts).some(([key, value]) =>
                !Object.hasOwn(r, key) || !Number.isSafeInteger(value?.correct) ||
                !Number.isSafeInteger(value?.total) || value.total < 1 ||
                value.correct < 0 || value.correct > value.total))
            throw Error("国語の正解数・回答数を確認してください。");
          next.cardCounts = { ...counts, ...old.cardCounts };
        }
        if (id === "ja" && input.selectedDeck !== undefined) {
          if (!["all", "modern", "classical"].includes(input.selectedDeck))
            throw Error("国語の教材設定を確認してください。");
          next.selectedDeck = old.selectedDeck ?? input.selectedDeck;
        }
        if (id === "history" && (input.settings || input.attempts)) {
          const fixed = readHistoryBackup(
            {
              ...input,
              ratings: r,
              attempts: input.attempts || [],
              settings: { ...historySettingsForBackup(old), ...input.settings },
            },
            inputCards,
            { allowArchivedCards: raw.format === "duo-library" },
          );
          next.settings = old.settings || fixed.settings;
          next.attempts = [
            ...new Map(
              [...fixed.attempts, ...(old.attempts || [])].map((a) => [
                a.id,
                a,
              ]),
            ).values(),
          ];
        }
        if (input.cardHistory)
          next.cardHistory = [
            ...new Map(
              [
                ...checkCardLog(input.cardHistory),
                ...(old.cardHistory || []),
              ].map((s) => [s.started, s]),
            ).values(),
          ];
      } else updated = inputCards.length - added;
    }
    changes[key] = next;
    lines.push(
      `${name}　追加 ${added}件・更新 ${updated}件・既存を保持 ${skipped}件`,
    );
  }
  if (raw?.format === "duo-word-notes") {
    if (raw.version !== 1 || !Array.isArray(raw.words))
      throw Error("単語補足の形式を確認してください。");
    const notes = new Map();
    for (const row of raw.words) {
      if (!Number.isSafeInteger(row?.number) || row.number < 1 ||
          !row.en || typeof row.en !== "string" || notes.has(row.number))
        throw Error("見出し語と単語番号の重複を確認してください。");
      const fields = {};
      for (const key of ["duoMeanings", "etymology", "etymologyKey"]) {
        if (!Object.hasOwn(row, key)) continue;
        const text = row[key];
        if (typeof text !== "string" || !text.trim() || text.length > 2000)
          throw Error("語義・語源の形式を確認してください。");
        fields[key] = text.trim();
      }
      if (!fields.duoMeanings && !fields.etymology) throw Error("補足が空です。");
      notes.set(row.number, { en: row.en, fields });
    }
    const old = snapshot.current;
    let count = 0;
    const items = (old?.items || []).map(item => {
      const note = notes.get(item.number);
      if (item.kind !== "word" || note?.en !== item.en) return item;
      count++;
      return { ...item, ...note.fields };
    });
    if (!count) throw Error("一致する英単語がありません。先に英語教材を登録してください。");
    changes.current = { ...old, items };
    lines.push(`英単語の補足を更新 ${count}件・番号または見出しが一致しないため対象外 ${notes.size - count}件。登録済みの訳と学習記録は保持します。`);
  } else if (raw?.format === "subject-materials-collection") {
    if (raw.version !== 1 || !Array.isArray(raw.materials) || !raw.materials.length)
      throw Error("一括教材の形式とバージョンを確認してください。");
    for (const material of raw.materials) {
      let id;
      if (material?.format === "duo-materials") id = "en";
      else if (material?.format === "geography-cards") id = "geography";
      else if (material?.format === "subject-cards" && ["ja", "history"].includes(material.subject))
        id = material.subject;
      else throw Error("一括教材に未対応の教材形式が含まれています。");
      if (material.version !== 1 || Object.hasOwn(changes, courses[id].key))
        throw Error("一括教材のバージョンと教科の重複を確認してください。");
      accept(id, material);
    }
  } else if (raw?.format === "duo-library") {
    if (
      raw.version !== 1 ||
      !raw.subjects ||
      typeof raw.subjects !== "object" ||
      Array.isArray(raw.subjects)
    )
      throw Error("全教科バックアップの形式が不正です。");
    for (const [id, input] of Object.entries(raw.subjects)) {
      if (!Object.hasOwn(courses, id))
        throw Error("未対応の教科が含まれています。");
      accept(id, input, true);
    }
    const meta = readMeta(raw.preferences),
      existing = snapshot.library;
    changes.library =
      existing && !existing.seeded
        ? {
            ...existing,
            tests: [
              ...new Map(
                [...meta.tests, ...existing.tests].map((t) => [t.id, t]),
              ).values(),
            ],
          }
        : meta;
    if (meta.translations || existing?.translations) {
      changes.library.translations = mergeTen(existing?.translations, meta.translations);
      lines.push("今日の10問の履歴を日付ごとに統合");
    }
    lines.push("テスト予定・目標を復元（登録済みの設定を優先）");
  } else if (
    raw?.format === "history-backup" ||
    raw?.format === "subject-cards"
  ) {
    if (
      raw.version !== 1 ||
      !["history", "ja"].includes(raw.subject) ||
      (raw.format === "history-backup" && raw.subject !== "history")
    )
      throw Error("教科とファイル形式を確認してください。");
    accept(raw.subject, raw, raw.format === "history-backup");
  } else if (raw?.version === 1 && raw.sessions)
    accept(raw.subject === "geography" ? "geography" : "en", raw, true);
  else
    accept(
      raw?.format === "geography-cards"
        ? "geography"
        : raw?.format === "duo-materials"
          ? "en"
          : course,
      raw,
    );
  return { changes, lines };
}
