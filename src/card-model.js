import { dailyGoal } from "./core.js";
import { priorityOrder, masteryIndex } from "./mastery.js";
export const ratingLabels = ["覚えていない", "微妙", "覚えた"];
export const historyCategories = Object.freeze({
  era: "年代",
  person: "人物",
  event: "出来事",
  term: "用語",
  other: "その他",
  uncategorized: "未分類",
});
export const isHistoryCategory = (value) =>
  typeof value === "string" && Object.hasOwn(historyCategories, value);
export const cardCategory = (card) => card.category ?? "uncategorized";
export const matchesCategory = (card, category) =>
  category === "all" || cardCategory(card) === category;
const defaults = {
  goal: dailyGoal,
  order: "number",
  filter: "all",
  category: "all",
  from: 0,
  to: 0,
  count: 0,
};
export const historySettings = (state) => ({ ...defaults, ...state.settings });
export const cardKey = (number) => `general:${number}`;

export function historyQueue(state) {
  const { from, to, order, filter, category, count } = historySettings(state);
  const cards = state.cards.filter((card) => {
    const { number } = card;
    if (!matchesCategory(card, category)) return false;
    if ((from && number < from) || (to && number > to)) return false;
    const rating = state.ratings[cardKey(number)];
    if (filter === "weak") return rating === 0 || rating === 1;
    if (filter === "new") return rating === undefined;
    return true;
  });
  const ordered =
    order === "random"
      ? priorityOrder(cards, masteryIndex(state), keyOf)
      : cards.sort((a, b) => a.number - b.number);
  return count ? ordered.slice(0, count) : ordered;
}

export function readHistoryBackup(
  raw,
  cards,
  { allowArchivedCards = false } = {},
) {
  const invalid = () =>
    Error("歴史総合のバックアップの記録・設定を確認してください。");
  if (
    !raw.ratings ||
    typeof raw.ratings !== "object" ||
    Array.isArray(raw.ratings) ||
    !Array.isArray(raw.attempts) ||
    !raw.settings ||
    typeof raw.settings !== "object" ||
    Array.isArray(raw.settings)
  )
    throw invalid();
  const numbers = new Set(cards.map(({ number }) => number));
  const keys = new Set(cards.map(({ number }) => cardKey(number)));
  const isRating = (rating) =>
    Number.isInteger(rating) && rating >= 0 && rating < ratingLabels.length;
  const ratings = {};
  for (const [key, rating] of Object.entries(raw.ratings)) {
    if (!keys.has(key) || !isRating(rating)) throw invalid();
    ratings[key] = rating;
  }
  const ids = new Set();
  const attempts = raw.attempts.map((item) => {
    const { id, number, rating, at } = item || {};
    if (
      typeof id !== "string" ||
      !/^[0-9a-f-]{36}$/.test(id) ||
      ids.has(id) ||
      (!numbers.has(number) &&
        !(allowArchivedCards && Number.isSafeInteger(number) && number > 0)) ||
      !isRating(rating) ||
      !Number.isSafeInteger(at) ||
      at <= 0 ||
      at > 8640000000000000
    )
      throw invalid();
    ids.add(id);
    return { id, number, rating, at };
  });
  return { ratings, attempts, settings: readSettings(raw.settings) };
}

export function readSettings(raw) {
  const { goal, order, filter, category = "all", from, to, count } = raw;
  if (
    !Number.isSafeInteger(goal) ||
    goal < 1 ||
    goal > 1000 ||
    !["number", "random"].includes(order) ||
    !["all", "weak", "new"].includes(filter) ||
    (category !== "all" && !isHistoryCategory(category)) ||
    ![from, to, count].every(
      (value) => Number.isSafeInteger(value) && value >= 0,
    ) ||
    count > 10000 ||
    (from && to && from > to)
  ) {
    throw Error("分類・出題範囲・問題数・1日の目標を確認してください。");
  }
  return { goal, order, filter, category, from, to, count };
}

export const subjects = {
  ja: {
    name: "国語",
    detail: "現代文単語・古文単語",
    decks: { modern: "現代文単語", classical: "古文単語" },
  },
  history: { name: "歴史総合", decks: { general: "歴史総合" } },
};
export const cardLimit = 10000;
export const keyOf = ({ deck, number }) => `${deck}:${number}`;

export function readSubjectCards(raw, id, backup = false) {
  if (
    raw?.format !== (backup ? "history-backup" : "subject-cards") ||
    raw.version !== 1 ||
    !Array.isArray(raw.cards)
  )
    throw Error(
      "カード教材のJSON形式を確認してください。ひな形をダウンロードできます。",
    );
  if (raw.subject !== id)
    throw Error("選択中の科目とJSONの科目が一致しません。");
  if ((!backup && !raw.cards.length) || raw.cards.length > cardLimit)
    throw Error("カードを1〜10,000件指定してください。");
  const seen = new Set();
  return raw.cards.map((card, index) => {
    const deck = card?.deck ?? (id === "history" ? "general" : "");
    if (
      typeof deck !== "string" ||
      !Object.hasOwn(subjects[id].decks, deck) ||
      !Number.isSafeInteger(card?.number) ||
      card.number < 1
    )
      throw Error(`${index + 1}件目のカードの分類と番号を確認してください。`);
    const { number, question, answer, category } = card;
    if (
      id === "history" &&
      category !== undefined &&
      !isHistoryCategory(category)
    )
      throw Error(
        `${index + 1}件目のカードの分類（category）を確認してください。`,
      );
    if (
      typeof question !== "string" ||
      !question.trim() ||
      typeof answer !== "string" ||
      !answer.trim()
    )
      throw Error(`${index + 1}件目の問題・答えを入力してください。`);
    const key = keyOf({ deck, number });
    if (seen.has(key))
      throw Error(
        `${subjects[id].decks[deck]}の番号${number}が重複しています。`,
      );
    seen.add(key);
    const result = {
      deck,
      number,
      question: question.trim(),
      answer: answer.trim(),
    };
    if (card.favorite === true) result.favorite = true;
    if (id === "history" && category !== undefined) result.category = category;
    return result;
  });
}
