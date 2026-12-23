import { level, levelCounts, masteryIndex, maxLevel, outcome } from "./mastery.js";
import { day, key, identity } from "./core.js";
import { quizSchedule, examSchedule } from "./schedule.js";

export const courses = {
  en: { name: "英語", key: "current", root: "#", symbol: "英" },
  geography: {
    name: "地理総合",
    key: "subject:geography",
    root: "#subject/geography/",
    symbol: "地",
  },
  history: {
    name: "歴史総合",
    key: "subject:history",
    root: "#subject/history/",
    symbol: "歴",
  },
  ja: { name: "国語", key: "subject:ja", root: "#subject/ja/", symbol: "国" },
};
export const routeFor = (course, route) => courses[course].root + route;
export const courseItems = (state) => state?.items || state?.cards || [];
export const itemId = (item) =>
  item.kind ? identity(item) : item.deck + ":" + item.number;
export const question = (item) => item.en ?? item.question;
export const answer = (item) => item.ja ?? item.answer;
export const testKinds = {
  weekly: "週テスト",
  proficiency: "実力テスト",
  regular: "定期考査",
};
export function seedCalendar(now = new Date()) {
  const year = now.getFullYear() - Number(now.getMonth() < 3);
  return [...quizSchedule, ...examSchedule].map((p) => {
    const [m, d] = (p.date || "").split("/").map(Number);
    return {
      id: p.id,
      title: p.label,
      date: m ? day(new Date(year + Number(m < 4), m - 1, d)) : "",
      type: p.date
        ? "weekly"
        : p.id.includes("proficiency")
          ? "proficiency"
          : "regular",
      course: "en",
      kind: "sentence",
      from: p.start,
      to: p.end,
    };
  });
}
export function checkTest(test) {
  if (
    !test ||
    !Object.hasOwn(courses, test.course) ||
    !Object.hasOwn(testKinds, test.type) ||
    typeof test.title !== "string" ||
    !test.title.trim() ||
    test.title.length > 100 ||
    typeof test.id !== "string" ||
    !/^[a-zA-Z0-9_-]{1,90}$/.test(test.id) ||
    typeof test.date !== "string" ||
    (test.date &&
      (!/^\d{4}-\d\d-\d\d$/.test(test.date) ||
        day(new Date(test.date + "T12:00:00")) !== test.date)) ||
    !["sentence", "word", "general", "modern", "classical"].includes(
      test.kind,
    ) ||
    !Number.isSafeInteger(test.from) ||
    !Number.isSafeInteger(test.to) ||
    test.from < 1 ||
    test.to < test.from ||
    test.to - test.from > 10000 ||
    !kindsFor(test.course).some(([id]) => id === test.kind)
  )
    throw Error("テスト名・日付・教材の種類・番号範囲を確認してください。");
  return test;
}
export function kindsFor(id) {
  if (id === "ja")
    return [
      ["modern", "現代文"],
      ["classical", "古文"],
    ];
  if (id === "history") return [["general", "歴史カード"]];
  return [
    ["sentence", id === "en" ? "例文" : "理解問題"],
    ["word", id === "en" ? "単語" : "用語"],
  ];
}
export function upcoming(tests, type, today = day()) {
  return tests
    .filter((t) => t.type === type && t.date && t.date >= today)
    .sort(
      (a, b) =>
        a.date.localeCompare(b.date) || a.title.localeCompare(b.title, "ja"),
    )[0];
}
export const remainingDays = (date, today = day()) =>
  (Date.parse(date) - Date.parse(today)) / 86400000;
export function rating(state, item) {
  if (!item.kind) return state.ratings?.[itemId(item)] ?? null;
  const records = ["en-ja", "ja-en"]
    .map((dir) => state.records?.[key(item, dir)])
    .filter(Boolean);
  return records.sort((a, b) => b.updated - a.updated)[0]?.rating ?? null;
}
export function readiness(test, state) {
  const items = courseItems(state).filter(
    (i) =>
      (i.kind || i.deck) === test.kind &&
      i.number >= test.from &&
      i.number <= test.to,
  );
  const index = masteryIndex(state);
  const counts = levelCounts(items, index, itemId);
  const weak = items.filter(i => level(index.get(itemId(i))) < maxLevel);
  const assessed = items.filter(i => index.has(itemId(i))).length;
  const points = counts.reduce((sum, count, i) => sum + count * i, 0);
  const total = test.to - test.from + 1;
  return {
    items,
    weak,
    total,
    counts,
    assessed,
    missing: total - items.length,
    percent: assessed ? Math.round((100 * points) / (total * maxLevel)) : null,
  };
}
export function historyRows(states) {
  const rows = [];
  for (const [course, subject] of Object.entries(courses)) {
    const state = states[subject.key] || {};
    for (const s of state.sessions || []) {
      const graded = s.attempts.filter((a) => outcome(a) !== "unknown");
      rows.push({
        course,
        id: s.id,
        at: s.started,
        count: s.attempts.length,
        seconds: s.seconds,
        mode: s.practice?.config?.answerMode,
        correct: graded.length
          ? Math.round(
              (100 * graded.filter((a) => outcome(a) === "correct").length) /
                graded.length,
            )
          : null,
        running: !s.ended && state.activeStudy?.sessionId === s.id,
      });
    }
    const cards = state.cardHistory || [];
    const log = [...cards];
    for (const s of [state.lastSession, state.activeSession])
      if (s && !log.some((v) => v.started === s.started)) log.push(s);
    for (const s of log)
      rows.push({
        course,
        id: String(s.started),
        at: s.started,
        count: s.index,
        byDay: s.byDay,
        totals: s.totals,
        seconds: s.ended ? (s.ended - s.started) / 1000 : null,
        mode: "card",
        correct: s.index ? Math.round(100 * s.totals[2] / s.index) : null,
        running: !s.ended,
      });
    if (course === "history") {
      const days = new Map();
      // Old histories have individual answers but no session log. Index recorded intervals
      // once so large mixed histories do not scan every session for every answer.
      const intervals = log
        .map((s) => [s.started, s.ended ?? Infinity])
        .sort((a, b) => a[0] - b[0]);
      const merged = [];
      for (const [from, to] of intervals) {
        const prev = merged.at(-1);
        if (prev && prev[1] >= from) prev[1] = Math.max(prev[1], to);
        else merged.push([from, to]);
      }
      for (const a of state.attempts || []) {
        let lo = 0,
          hi = merged.length;
        while (lo < hi) {
          const mid = (lo + hi) >>> 1;
          if (merged[mid][0] <= a.at) lo = mid + 1;
          else hi = mid;
        }
        if (lo && merged[lo - 1][1] >= a.at) continue;
        const date = day(a.at);
        const r = days.get(date) || {
          course,
          id: date,
          totals: [0, 0, 0],
          at: a.at,
          count: 0,
          mode: "card",
          correct: null,
          seconds: null,
        };
        r.count++;
        r.totals[a.rating]++;
        r.correct = Math.round(100 * r.totals[2] / r.count);
        days.set(date, r);
      }
      rows.push(...days.values());
    }
  }
  return rows.sort((a, b) => b.at - a.at);
}
