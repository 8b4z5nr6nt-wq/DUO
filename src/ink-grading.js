import { normalize } from "./core.js";

function key(text, settings) {
  // OCR often inserts spaces next to punctuation and between Japanese glyphs.
  const normalized = normalize(
    text.replace(/[‘’ʼ]/g, "'").replace(/[“”]/g, '"'),
    settings,
  )
    .replace(/\s+([,.;:!?])/g, "$1")
    .replace(/([ぁ-ヿ一-鿿々、。])\s+(?=[ぁ-ヿ一-鿿々、。])/gu, "$1")
    .replace(/[。.]$/u, "")
    .trim();
  // OCR can insert a space within a handwritten word, or miss a word
  // boundary altogether. Keep strict spacing if requested in settings.
  return settings.ignoreSpaces ? normalized.replace(/\s+/gu, "") : normalized;
}

function wordForms(text, japanese) {
  const raw = text.replace(/[¹²³⁴]/g, "").normalize("NFKC");
  // Parentheses in DUO headwords mark an optional part or a gloss.
  const forms = [
    raw,
    raw.replace(/\([^()]*\)/g, " "),
    raw.replace(/[()]/g, ""),
  ];
  if (!japanese && raw.includes("[")) {
    forms.push(
      raw.replace(/\[[^\]]*\]/g, ""),
      raw.replace(/[a-z']+\s*\[([^\]]+)\]/gi, "$1"),
    );
  }
  const values = [];
  for (const form of forms) {
    const clean = form
      .replace(/\.{2,}|[~〜]/g, japanese ? "" : " ")
      .replace(/\s+/g, " ")
      .trim();
    values.push(clean);
    if (japanese && /^(?:\.{2,}|[~〜])/.test(form.trim()))
      values.push(clean.replace(/^(?:から|に|を|と|が|の|で|へ)/, ""));
  }
  return values;
}

export function matchesInk(text, item, direction, settings) {
  const japanese = direction === "en-ja";
  const expected = japanese
    ? [item.ja, ...(item.aliasesJa || [])]
    : [item.en, ...(item.aliasesEn || [])];
  const actual = key(text, settings);
  if (!actual) return false;
  if (item.kind === "word" && japanese) {
    for (const gloss of [item.ja, item.duoMeanings, item.otherMeanings]) {
      if (gloss) expected.push(...gloss.split(/[、,／/；;\n]/u));
    }
  }
  return expected.some(
    (value) =>
      value &&
      (key(value, settings) === actual ||
        (item.kind === "word" &&
          wordForms(value, japanese).some(
            (form) => key(form, settings) === actual,
          ))),
  );
}

// Require consistent readings at two stroke thicknesses. A weak line must
// not disappear from a sentence or turn into an automatic mistake.
export function gradeInk(lines, item, direction, settings) {
  if (!lines?.length) return { text: "", grade: "unknown" };
  const best = lines.map(([a, b]) => (a.mean >= b.mean ? a : b));
  const text = best
    .map((part) => part.text)
    .join(direction === "ja-en" ? " " : "")
    .trim();
  const match = matchesInk(text, item, direction, settings);
  const stable = lines.every(
    ([a, b]) =>
      /[\p{L}\p{N}]/u.test(a.text) &&
      key(a.text, settings) === key(b.text, settings) &&
      Math.max(a.mean, b.mean) >= (match ? 0.79 : 0.93) &&
      Math.min(a.mean, b.mean) >= (match ? 0.58 : 0.83) &&
      Math.max(a.min, b.min) >= (match ? 0.32 : 0.65),
  );
  return {
    text,
    grade: stable ? (match ? "correct" : "incorrect") : "unknown",
  };
}
