import {
  compareSentence,
  refineReading,
  spellingCheck,
  voteCharacters,
} from "./ink-sentence.js";
import { distance, normalize } from "./core.js";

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

// Vote before looking at the expected answer. If each pass misreads a
// different word, the line can still have a majority at every position.
function voteLine(candidates, settings, englishSentence) {
  const ranked = [...candidates].sort((a, b) => b.mean - a.mean);
  for (const candidate of ranked) {
    const votes = ranked.filter(
      (other) => key(candidate.text, settings) === key(other.text, settings),
    );
    if (votes.length >= 2) {
      // A 2:2 tie is still a tie when a fifth view disagrees with both.
      const rest = ranked.filter((r) => !votes.includes(r));
      if (
        !rest.some(
          (r) =>
            rest.filter((v) => key(v.text, settings) === key(r.text, settings))
              .length >= votes.length,
        )
      )
        return { text: candidate.text, votes };
    }
  }
  if (
    settings.ignoreSpaces &&
    (ranked.length === 3 || (englishSentence && ranked.length > 3)) &&
    ranked.every((r) => r.mean >= 0.82)
  ) {
    const words = ranked.map((r) => r.text.trim().split(/\s+/));
    if (
      words[0].length >= 3 &&
      words.every((w) => w.length === words[0].length)
    ) {
      const chosen = words[0].map((_, i) => {
        const options = words.map((w) => w[i]);
        return options.find(
          (word) =>
            options.filter((w) => key(w, settings) === key(word, settings))
              .length >
            options.length / 2,
        );
      });
      if (chosen.every(Boolean))
        return { text: chosen.join(" "), votes: ranked };
    }
  }
  if (englishSentence && ranked.every((r) => r.mean >= 0.78)) {
    const voted = voteCharacters(ranked.map((r) => r.text));
    if (voted) return { text: voted, votes: ranked };
  }
  return { text: ranked[0].text, votes: [] };
}

// Similarity is used for detecting a different sentence, never for accepting
// a misspelling. Limit the work for long pasted passages or large imports.
function letters(value) {
  return value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");
}

function similarity(a, b) {
  return 1 - distance(a, b) / Math.max(a.length, b.length, 1);
}

function otherSentence(actual, item, items) {
  let best = 0,
    second = 0,
    number;
  // A single edit can destroy at most three overlapping trigrams.
  // Skip unrelated sentences before computing the full edit distance.
  const grams = new Set();
  for (let i = 2; i < actual.length; i++) grams.add(actual.slice(i - 2, i + 1));
  for (const other of items) {
    if (other.kind !== "sentence" || other.number === item.number) continue;
    const candidate = letters(other.en);
    const limit = Math.floor(Math.max(candidate.length, actual.length) * 0.2);
    if (Math.abs(candidate.length - actual.length) > limit) continue;
    let misses = 0;
    for (let i = 2; i < candidate.length && misses <= 3 * limit; i++)
      if (!grams.has(candidate.slice(i - 2, i + 1))) misses++;
    if (misses > 3 * limit) continue;
    const score = similarity(actual, candidate);
    if (score > best) {
      second = best;
      best = score;
      number = other.number;
    } else second = Math.max(score, second);
  }
  return best >= 0.87 && best - second >= 0.06 ? number : undefined;
}

function sentenceEvidence(lines, chosen, text, item, items) {
  const actual = letters(text);
  if (actual.length < 18 || actual.length > 400 || !/[a-z]/.test(actual))
    return null;
  // Every line must have two independently legible, similar readings. A
  // missing or illegible line should not turn into a recorded mistake.
  const consistent = lines.every((variants, i) => {
    const value = letters(chosen[i].text);
    return (
      value &&
      variants.filter(
        (r) => r.mean >= 0.78 && similarity(value, letters(r.text)) >= 0.8,
      ).length >= 2
    );
  });
  if (!consistent) return null;
  const close = [item.en, ...(item.aliasesEn || [])].some(
    (answer) => similarity(actual, letters(answer)) > 0.6,
  );
  if (close) return null;
  return {
    reason: "different",
    nearbyNumber: otherSentence(actual, item, items),
  };
}

// A single disputed word can be confirmed without retyping a sentence.
// Offer only text actually read from the ink, never a dictionary completion.
function disputedWord(lines, chosen, item, direction, settings) {
  if (direction !== "ja-en") return;
  for (const [i, variants] of lines.entries()) {
    const original = chosen[i].text.trim().split(/\s+/);
    for (const variant of variants) {
      if (variant.mean < 0.6 || variant.text === chosen[i].text) continue;
      const revised = variant.text.trim().split(/\s+/);
      if (revised.length !== original.length) continue;
      const changes = revised
        .map((word, j) => (word === original[j] ? -1 : j))
        .filter((j) => j >= 0);
      // A short re-read may recover one word but misread its neighbour.
      // Test each observed substitution in isolation, for confirmation only.
      if (
        changes.length > 1 &&
        (item.kind !== "sentence" || changes.length > 2 || variant.mean < 0.8)
      )
        continue;
      for (const j of changes) {
        const words = [...original];
        words[j] = revised[j];
        const text = chosen
          .map((part, k) => (k === i ? words.join(" ") : part.text))
          .join(" ")
          .trim();
        if (matchesInk(text, item, direction, settings))
          return { from: original[j], to: revised[j], text };
      }
    }
  }
}

// Two passes can make the same substitution. A nearly matching spelling
// with weak characters warrants confirmation, never automatic credit.
function uncertainSpelling(text, chosen, item, settings) {
  const actual = key(text, settings);
  if (actual.length < 3 || actual.length > 400) return false;
  if (
    chosen.every(({ votes }) => votes.filter((v) => v.min >= 0.9).length >= 2)
  )
    return false;
  const limit = Math.max(1, Math.floor(actual.length * 0.08));
  return [item.en, ...(item.aliasesEn || [])].some((value) => {
    const expected = key(value, settings);
    return (
      Math.abs(actual.length - expected.length) <= limit &&
      distance(actual, expected) <= limit
    );
  });
}

export function gradeInk(lines, item, direction, settings, items = []) {
  if (!lines?.length || lines.some((row) => !row?.length))
    return { text: "", grade: "unknown" };
  const englishSentence = direction === "ja-en" && item.kind === "sentence";
  const chosen = lines.map((row) => voteLine(row, settings, englishSentence));
  if (
    englishSentence &&
    settings.ignoreCase &&
    lines.some((row) => row.length >= 4)
  ) {
    const vocabulary = new Set();
    for (const entry of items) {
      for (const word of entry.en?.toLowerCase().match(/[a-z]{5,}/g) ?? [])
        vocabulary.add(word);
    }
    if (vocabulary.size >= 100) {
      for (const [i, row] of lines.entries())
        chosen[i] = refineReading(chosen[i], row, vocabulary);
    }
  }
  const text = chosen
    .map((part) => part.text)
    .join(direction === "ja-en" ? " " : "")
    .trim();
  const match = matchesInk(text, item, direction, settings);
  const stable = chosen.every(
    ({ text, votes }) =>
      /[\p{L}\p{N}]/u.test(text) &&
      votes.length >= 2 &&
      votes[0].mean >= (match ? 0.79 : 0.93) &&
      votes[1].mean >= (match ? 0.58 : 0.83) &&
      (Math.max(...votes.map((v) => v.min)) >= (match ? 0.32 : 0.65) ||
        (match &&
          englishSentence &&
          text.trim().split(/\s+/).length >= 5 &&
          votes.filter(
            (v) =>
              v.mean >= 0.85 && key(v.text, settings) === key(text, settings),
          ).length >= 2)),
  );
  if (match) return { text, grade: stable ? "correct" : "unknown" };
  const alternative = disputedWord(lines, chosen, item, direction, settings);
  const review = englishSentence
    ? compareSentence(item.en, text, lines)
    : undefined;
  if (alternative) return { text, grade: "unknown", alternative, review };
  if (review) {
    const fragmented = (text.match(/\b[b-hj-z]\b/gi)?.length ?? 0) >= 2;
    const clear =
      stable &&
      !fragmented &&
      chosen.every(
        (part) => part.votes.filter((v) => v.min >= 0.9).length >= 2,
      );
    const grade = review.missing.length || clear ? "incorrect" : "unknown";
    const suggestion =
      grade === "unknown" && settings.ignoreCase && settings.ignoreSpaces
        ? spellingCheck(review, items)
        : undefined;
    return { text, grade, review, suggestion };
  }
  if (direction === "ja-en" && uncertainSpelling(text, chosen, item, settings))
    return { text, grade: "unknown", reason: "spelling" };
  if (direction === "ja-en" && item.kind === "sentence") {
    const evidence = sentenceEvidence(lines, chosen, text, item, items);
    if (evidence) return { text, grade: "incorrect", ...evidence };
  }
  return { text, grade: stable ? "incorrect" : "unknown" };
}
