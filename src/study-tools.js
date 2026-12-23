import { priorityOrder, masteryIndex } from "./mastery.js";
const special = /[“”"「」『』＄$€£¥￥!?！？:;。、,.…（）()]/u;
export function answerScaffold(expected) {
  if (!special.test(expected)) return null;
  let slot = 0;
  return expected
    .split(/([“”"「」『』＄$€£¥￥!?！？:;。、,.…（）()])/u)
    .filter(Boolean)
    .flatMap((text) => {
      if (special.test(text) || !text.trim()) return [{ text }];
      const m = text.match(/^(\s*)([\s\S]*?\S)(\s*)$/);
      return [
        ...(m[1] ? [{ text: m[1] }] : []),
        { slot: slot++ },
        ...(m[3] ? [{ text: m[3] }] : []),
      ];
    });
}
export function scaffoldAnswer(parts, values) {
  const filled = values.filter((v) => v?.trim());
  // Full pasted answers remain usable, including their own punctuation.
  if (filled.length === 1 && values[0]?.trim() && special.test(values[0]))
    return values[0];
  if (!filled.length) return "";
  return parts
    .map((p) => (p.slot === undefined ? p.text : values[p.slot] || ""))
    .join("");
}
export function dailyWords(state, date, kind = "word") {
  const typed = new Map(),
    latest = new Map();
  for (const session of state.sessions)
    for (const attempt of session.attempts) {
      if (kind !== "all" && attempt.kind !== kind) continue;
      const id = `${attempt.kind}:${attempt.number}`;
      const previous = latest.get(id);
      if (!previous || attempt.at >= previous.at) latest.set(id, attempt);
      if (attempt.inputMode === undefined || attempt.inputMode === "text") {
        const old = typed.get(id);
        if (!old || attempt.at >= old.at) typed.set(id, attempt);
      }
    }
  const hash = (number) => {
    let h = 2166136261;
    for (const c of `${date}:${number}`)
      h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    // Mix adjacent numbers before applying the accuracy weights.
    h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
    h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
    return (h ^ (h >>> 16)) >>> 0;
  };
  const available = state.items.filter((i) => {
    const id = `${i.kind}:${i.number}`;
    return typed.get(id)?.rating === 2 && latest.get(id)?.rating === 2;
  });
  const id = (i) => `${i.kind}:${i.number}`;
  return priorityOrder(
    available, masteryIndex(state), id, (i) => hash(id(i)) / 2 ** 32,
  ).slice(0, 10);
}
function formPattern(form) {
  const escaped = form
    .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    .replace(/['’]/g, "['’]");
  return new RegExp(
    String.raw`(^|[^\p{L}\p{N}])(${escaped})(?=$|[^\p{L}\p{N}])`,
    "giu",
  );
}
export function wordInSentence(word, sentence) {
  if (word.kind !== "word" || word.section !== sentence.section) return false;
  if (word.sentenceNumber != null) return word.sentenceNumber === sentence.number;
  // Older flat imports may have only a headword and a section.
  const form = (word.sentenceForm || word.en)
    .replace(/(?:\.{3}|…)+$/u, "")
    .trim();
  return Boolean(form) && formPattern(form).test(sentence.en);
}
export function sentenceWords(sentence, items) {
  return items
    .filter((word) => wordInSentence(word, sentence))
    .sort((a, b) => a.number - b.number);
}
export function cardWordSegments(sentence, items) {
  const candidates = [];
  for (const word of items) {
    if (
      word.kind !== "word" ||
      word.sentenceNumber !== sentence.number ||
      word.section !== sentence.section
    )
      continue;
    const form = word.sentenceForm || word.en;
    const translation = word.sentenceTranslation;
    if (!translation || !sentence.ja.includes(translation)) continue;
    const re = formPattern(form);
    for (const m of sentence.en.matchAll(re)) {
      const start = m.index + m[1].length;
      candidates.push({
        start,
        end: start + m[2].length,
        text: m[2],
        translation,
      });
    }
  }
  candidates.sort((a, b) => a.start - b.start || b.end - a.end);
  let cursor = 0;
  const result = [];
  for (const c of candidates) {
    if (c.start < cursor) continue;
    if (c.start > cursor)
      result.push({ text: sentence.en.slice(cursor, c.start) });
    result.push(c);
    cursor = c.end;
  }
  if (cursor < sentence.en.length)
    result.push({ text: sentence.en.slice(cursor) });
  return result;
}

// Prefer the textbook's explicit link and surface form. For older imports,
// only infer a link from a whole word or phrase in the same section.
export function wordExample(word, items) {
  if (word.kind !== "word") return null;
  const sentence = items.find(s => s.kind === "sentence" && wordInSentence(word, s));
  if (!sentence) return null;
  const parts = [];
  let cursor = 0;
  for (const raw of [word.sentenceForm, word.en]) {
    const form = raw?.replace(/(?:\.{3}|…)+$/u, "").trim();
    if (!form) continue;
    for (const match of sentence.en.matchAll(formPattern(form))) {
      const start = match.index + match[1].length;
      if (start > cursor) parts.push({ text: sentence.en.slice(cursor, start) });
      parts.push({ text: match[2], highlight: true });
      cursor = start + match[2].length;
    }
    if (cursor) break;
  }
  if (cursor < sentence.en.length) parts.push({ text: sentence.en.slice(cursor) });
  return { number: sentence.number, parts, ja: sentence.ja };
}
