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
  const heard = expected.map((word, i) => {
    const start = offset;
    offset += word.length * 2;
    return slots.slice(start, offset + Number(i === words.length - 1)).join("");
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
  return { words, indices, missing };
}
