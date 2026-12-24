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
  [
    "low",
    "正答率50%未満",
    ({ stats }) => stats?.total > 0 && stats.correct * 2 < stats.total,
  ],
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
  if (cid === "en") return item.kind === "sentence" ? "例文" : "単語";
  return item.kind === "sentence" ? "問題" : "用語";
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
      const terms = searchText(item, [subject.name, group]);
      return {
        cid,
        item,
        group,
        groupId: cid + "/" + group,
        key: rowKey(cid, item),
        type: item.kind || (item.deck === "general" ? "sentence" : "word"),
        latest: rating(state, item),
        stats: index.get(itemId(item)),
        terms,
      };
    });
    batch.sort(
      (a, b) =>
        a.type.localeCompare(b.type) ||
        collator.compare(a.group, b.group) ||
        a.item.number - b.item.number,
    );
    rows.push(...batch);
  }
  return rows;
}
function searchText(item, prefix = []) {
  return normalize(
    [
      ...prefix,
      item.number,
      question(item),
      answer(item),
      item.related,
      item.aliasesEn,
      item.aliasesJa,
      item.duoMeanings,
      item.otherMeanings,
      item.etymology,
      item.notes,
      item.synonyms,
      item.sentenceForm,
      item.sentenceTranslation,
      item.partOfSpeech,
      ...(item.relatedWords || []).flatMap((w) => [w.en, w.ja]),
    ]
      .flat()
      .filter(Boolean)
      .join(" "),
  );
}

function matcher(query) {
  const tests = normalize(query)
    .split(" ")
    .map((token) => {
      const range = /^#(\d+)(?:[-〜~–](\d+))?$/.exec(token);
      if (range) {
        const [, first, last = first] = range;
        return (row) =>
          row.item.number >= Number(first) && row.item.number <= Number(last);
      }
      const term = token.replace(/^0+(?=\d+$)/, "");
      return (row) => row.terms.includes(term);
    });
  return (row) => tests.every((test) => test(row));
}

export function itemMatcher(query) {
  const test = matcher(query);
  return (item) => !query || test({ item, terms: searchText(item) });
}
export function findRows(rows, view) {
  const test = matcher(view.query);
  const eligible = rows.filter(
    (row) => (view.type === "all" || row.type === view.type) && test(row),
  );
  const accept = filters.find(([id]) => id === view.filter)[2];
  const matches = eligible.filter(accept);
  return {
    matches,
    counts: filters.map(([id, label, test]) => [
      id,
      label,
      eligible.filter(test).length,
    ]),
  };
}
