import { distance } from "./core.js";

// Odd slots line up characters. Even slots hold insertions between them.
// This lets "ofour" and "of our" line up without shifting the next word.
function align(base, value) {
  const n = base.length,
    m = value.length;
  const width = m + 1;
  const costs = new Uint16Array((n + 1) * width);
  for (let i = 1; i <= n; i++) costs[i * width] = i;
  for (let j = 1; j <= m; j++) costs[j] = j;
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      const k = i * width + j;
      costs[k] = Math.min(
        costs[k - width - 1] + Number(base[i - 1] !== value[j - 1]),
        costs[k - width] + 1,
        costs[k - 1] + 1,
      );
    }
  }
  const slots = Array(2 * n + 1).fill("");
  let i = n,
    j = m;
  while (i || j) {
    const k = i * width + j;
    // Keep a deletion contiguous on ties (e.g. "into the" → "the"
    // must not borrow the t from "into" and then drop the t from "the").
    if (i && i < n && !slots[2 * i + 1] && costs[k] === costs[k - width] + 1) {
      i--;
      continue;
    }
    if (
      i &&
      j &&
      costs[k] === costs[k - width - 1] + Number(base[i - 1] !== value[j - 1])
    ) {
      slots[2 * i - 1] = value[--j];
      i--;
    } else if (i && costs[k] === costs[k - width] + 1) i--;
    else slots[2 * i] = value[--j] + slots[2 * i];
  }
  return slots;
}

// Align the OCR passes to one another, without access to the answer.
// Require an absolute majority at every position, including omissions.
export function voteCharacters(readings) {
  const base = readings[0];
  if (
    readings.length < 3 ||
    base.length < 10 ||
    readings.some((s) => s.length > 400)
  )
    return;
  const rows = readings.map((s) => align(base, s));
  let text = "";
  for (let i = 0; i < rows[0].length; i++) {
    const values = rows.map((r) => r[i]);
    const majority = values.find(
      (v) => values.filter((x) => x === v).length > values.length / 2,
    );
    if (majority === undefined) return;
    text += majority;
  }
  return text;
}

const letters = (s) =>
  s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");

// Word boundaries can disambiguate a run of missing letters. Only suggest
// a gap when the rest of the sentence lines up and there is a unique best
// place for it. This hint alone never decides the grade.
function locateGap(expected, text) {
  const tokens =
    text.match(/[a-z0-9]+(?:['’][a-z0-9]+)*/gi)?.map(letters) ?? [];
  const count = expected.length - tokens.length;
  if (count < 1 || count > 2 || tokens.join("") !== letters(text)) return;
  let best = Infinity,
    result;
  for (let start = 1; start < tokens.length; start++) {
    const costs = tokens.map((token, j) =>
      distance(token, expected[j < start ? j : j + count]),
    );
    if (costs[start - 1] + costs[start] > 1 || costs.some((c) => c > 1))
      continue;
    const score = costs.reduce((a, b) => a + b, 0);
    if (score === best) result = undefined;
    if (score < best) {
      best = score;
      result = [...tokens];
      result.splice(start, 0, ...Array(count).fill(""));
    }
  }
  return result;
}

// Allow the learner to confirm specific one-letter readings in a single
// tap. An actual alternative from OCR takes precedence. Do not suggest
// filling in missing words or replacing other known words.
export function spellingCheck(review, items) {
  const { words, indices, heard } = review;
  if (indices.length > 3) return;
  const differences = [];
  for (const i of indices) {
    const from = heard[i],
      to = letters(words[i]);
    if (
      !/^[a-z]{5,}$/.test(from) ||
      from.length !== to.length ||
      distance(from, to) !== 1
    )
      return;
    differences.push({ from, to });
  }
  const known = new Set(differences.map((d) => d.from));
  if (
    items.some((item) =>
      item.en
        ?.toLowerCase()
        .match(/[a-z]+/g)
        ?.some((w) => known.has(w)),
    )
  )
    return;
  return differences;
}

// Word comparison is for review. Similarity to the reference never earns
// credit. A whole word absent between matching neighbours is called out
// separately from an unclear spelling.
export function compareSentence(answer, text, lines) {
  const words = answer.match(/\S+/g)?.filter((w) => letters(w)) ?? [];
  const expected = words.map(letters);
  const base = expected.join("");
  const value = letters(text);
  if (
    words.length < 5 ||
    base.length > 400 ||
    value.length > 400 ||
    value.length < base.length * 0.6 ||
    value.length > base.length * 1.35
  )
    return;
  const reverse = (s) => s.split("").reverse().join("");
  const slots = align(reverse(base), reverse(value)).reverse().map(reverse);
  let offset = 0;
  const gap = locateGap(expected, text);
  const heard =
    gap ??
    expected.map((word, i) => {
      const start = offset;
      offset += word.length * 2;
      return slots
        .slice(start, offset + Number(i === words.length - 1))
        .join("");
    });
  const indices = expected
    .map((_, i) => i)
    .filter((i) => heard[i] !== expected[i]);
  if (!indices.length || indices.length > words.length / 2) return;
  const missing = indices.filter((i) => {
    if (
      heard[i] ||
      !i ||
      i === expected.length - 1 ||
      expected[i].length < 2 ||
      heard[i - 1] !== expected[i - 1] ||
      heard[i + 1] !== expected[i + 1]
    )
      return false;
    const before = expected[i - 1],
      after = expected[i + 1];
    if (before.length + after.length < 4) return false;
    const complete = before + expected[i] + after;
    // Don't infer omissions across line breaks or from a single poor scan.
    return lines.some(
      (row) =>
        row.filter((r) => r.mean >= 0.75).length >= 2 &&
        row.every((r) => {
          const tokens = r.text
            .trim()
            .split(/\s+/)
            .map(letters)
            .filter(Boolean);
          return (
            tokens.some((w, j) => w === before && tokens[j + 1] === after) &&
            !tokens.join("").includes(complete)
          );
        }),
    );
  });
  const possible = gap
    ? indices.filter((i) => !heard[i] && !missing.includes(i))
    : [];
  return { words, indices, missing, possible, heard };
}

// A thin stroke may repeatedly win by a small margin (e.g. n/u). Inspect
// only one disputed letter per line, using the whole course as a lexicon.
// There is deliberately no parameter for the current question or solution.
export function refineReading(part, row, vocabulary) {
  if (part.votes.length < 2 || row.length < 4 || part.text.length > 400)
    return part;
  const tokens = (s) => [...s.matchAll(/[a-z]+/gi)];
  const original = tokens(part.text);
  const scans = row
    .filter((r) => r.confidence && r.mean >= 0.75)
    .map((r) => ({
      tokens: tokens(r.text),
      confidence: r.confidence,
    }))
    .filter((r) => r.tokens.length === original.length);
  if (scans.length < 4) return part;
  let update;
  for (const [i, token] of original.entries()) {
    const raw = token[0].toLowerCase();
    if (raw.length < 5 || vocabulary.has(raw)) continue;
    const reads = scans.map((r) => r.tokens[i][0].toLowerCase());
    const choices = new Set(reads.filter((w) => vocabulary.has(w)));
    if (choices.size !== 1) continue;
    const [word] = choices;
    if (raw.length !== word.length || distance(raw, word) !== 1) continue;
    const offset = [...word].findIndex((ch, j) => ch !== raw[j]);
    const scores = (w) =>
      scans.flatMap((r, k) =>
        reads[k] === w ? [r.confidence[r.tokens[i].index + offset]] : [],
      );
    const old = scores(raw),
      proposed = scores(word);
    if (
      old.length < 2 ||
      proposed.length < 2 ||
      Math.max(...old) >= 0.7 ||
      Math.max(...proposed) < 0.6 ||
      Math.max(...proposed) <= Math.max(...old)
    )
      continue;
    if (update) return part;
    const position = token.index + offset;
    const ch =
      part.text[position] === raw[offset]
        ? word[offset]
        : word[offset].toUpperCase();
    update = {
      ...part,
      text: part.text.slice(0, position) + ch + part.text.slice(position + 1),
    };
  }
  return update ?? part;
}
