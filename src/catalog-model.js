import {
  courses,
  courseItems,
  rating,
  itemId,
  question,
  answer,
} from "./library-model.js";
import { cardCategory, historyCategories, subjects } from "./card-model.js";
import { level, masteryIndex, maxLevel } from "./mastery.js";

export const filters = [
  ["all", "すべて", () => true],
  ["favorite", "お気に入り", (row) => row.item.favorite],
  ["weak", "苦手", (row) => row.latest === 0 || row.latest === 1],
  ["new", "未学習", (row) => !row.stats],
  ["zero", "正解なし", (row) => row.stats && !row.stats.correct],
  ...Array.from({ length: maxLevel }, (_, i) => [
    i + 1 === maxLevel ? "done" : "level" + (i + 1),
    "Lv." + (i + 1) + (i + 1 === maxLevel ? " 習得" : ""),
    (row) => level(row.stats) === i + 1,
  ]),
];
const normalize = (value) =>
  String(value ?? "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/\s+/g, " ")
    .trim();
const collator = new Intl.Collator("ja", { numeric: true });
function groupName(cid, item) {
  if (cid === "history") return historyCategories[cardCategory(item)];
  if (cid === "ja") return subjects.ja.decks[item.deck];
  return item.section ? "セクション " + item.section : "セクション未指定";
}
export const rowKey = (cid, item) => cid + "/" + itemId(item);
export function buildCatalog(snapshot, course = "all") {
  const rows = [];
  for (const [cid, subject] of Object.entries(courses)) {
    if (course !== "all" && cid !== course) continue;
    const state = snapshot[subject.key];
    const index = masteryIndex(state);
    const batch = courseItems(state).map((item) => {
      const group = groupName(cid, item);
      const terms = [
        subject.name,
        group,
        item.number,
        question(item),
        answer(item),
        item.related,
        item.aliasesEn,
        item.aliasesJa,
        item.duoMeanings,
        item.otherMeanings,
        item.etymology,
        item.sentenceForm,
        item.sentenceTranslation,
        item.partOfSpeech,
        ...(item.relatedWords || []).flatMap((w) => [w.en, w.ja]),
      ];
      return {
        cid,
        item,
        group,
        groupId: cid + "/" + group,
        key: rowKey(cid, item),
        type: item.kind || (item.deck === "general" ? "sentence" : "word"),
        latest: rating(state, item),
        stats: index.get(itemId(item)),
        terms: normalize(terms.flat().filter(Boolean).join(" ")),
      };
    });
    batch.sort(
      (a, b) =>
        collator.compare(a.group, b.group) ||
        a.type.localeCompare(b.type) ||
        a.item.number - b.item.number,
    );
    rows.push(...batch);
  }
  return rows;
}
// Prefix an ID with # to distinguish exact item numbers from text in an answer.
function matcher(query) {
  const terms = normalize(query)
    .split(" ")
    .map((token) => {
      const range = /^#(\d+)(?:[-〜~–](\d+))?$/.exec(token);
      if (!range) return (row) => row.terms.includes(token);
      const [, from, to = from] = range;
      return (row) =>
        row.item.number >= Number(from) && row.item.number <= Number(to);
    });
  return (row) => terms.every((test) => test(row));
}
export function findRows(rows, view) {
  const test = matcher(view.query);
  const eligible = rows.filter(
    (row) => (view.type === "all" || row.type === view.type) && test(row),
  );
  const groups = new Map();
  const accept = filters.find(([id]) => id === view.filter)[2];
  const scope = [];
  const matches = [];
  let total = 0;
  for (const row of eligible) {
    const id = row.groupId;
    if (!groups.has(id))
      groups.set(id, { id, label: row.group, cid: row.cid, count: 0, done: 0 });
    const included = accept(row);
    if (included) {
      total++;
      const group = groups.get(id);
      group.count++;
      if (level(row.stats) === maxLevel) group.done++;
    }
    if (!view.group || view.group === id) {
      scope.push(row);
      if (included) matches.push(row);
    }
  }
  return {
    matches,
    total,
    groups: [...groups.values()],
    counts: filters.map(([id, label, test]) => [
      id,
      label,
      scope.filter(test).length,
    ]),
  };
}
