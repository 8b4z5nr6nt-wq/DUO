import { matchScore } from "./core.js";

// Keep original graphemes for display while comparing with the grading rules.
function tokens(text, settings) {
  const units = [];
  const segmenter = new Intl.Segmenter("en", { granularity: "grapheme" });
  for (const { segment, index } of segmenter.segment(text)) {
    let key = segment.normalize("NFKC");
    if (settings.ignoreCase) key = key.toLowerCase();
    if (settings.ignorePunctuation && /^\p{P}+$/u.test(key)) continue;
    if (/^\s+$/.test(key)) {
      if (!units.length) continue;
      if (settings.ignoreSpaces) {
        if (units.at(-1).key === " ") continue;
        key = " ";
      }
    }
    units.push({ key, index, end: index + segment.length });
  }
  while (units.length && /^\s+$/.test(units.at(-1).key)) units.pop();
  return units;
}

function render(text, units, tag, esc) {
  let html = "",
    start = 0;
  for (const u of units) {
    if (!u.changed) continue;
    html += esc(text.slice(start, u.index));
    html += `<${tag}>${esc(text.slice(u.index, u.end))}</${tag}>`;
    start = u.end;
  }
  return html + esc(text.slice(start));
}

export function spellingFeedback(input, answers, settings, esc) {
  const scores = answers.map((answer) => matchScore(input, [answer], settings));
  const best = scores.indexOf(Math.max(...scores));
  const expected = answers[best];
  const a = tokens(input, settings),
    b = tokens(expected, settings);
  // Trace minimum edits so missing letters don't color the rest of a sentence.
  let i = a.length,
    j = b.length;
  const stride = j + 1;
  if ((i + 1) * stride > 4_000_000) return null;
  const cost = new Uint32Array((i + 1) * stride);
  for (let x = 0; x <= i; x++) cost[x * stride] = x;
  for (let y = 0; y <= j; y++) cost[y] = y;
  for (let x = 1; x <= i; x++) {
    for (let y = 1; y <= j; y++) {
      const k = x * stride + y;
      const diagonal = cost[k - stride - 1];
      cost[k] =
        a[x - 1].key === b[y - 1].key
          ? diagonal
          : 1 + Math.min(diagonal, cost[k - stride], cost[k - 1]);
    }
  }
  while (i || j) {
    const k = i * stride + j;
    if (i && j && a[i - 1].key === b[j - 1].key) {
      i--;
      j--;
    } else if (i && j && cost[k] === cost[k - stride - 1] + 1) {
      a[--i].changed = true;
      b[--j].changed = true;
    } else if (i && cost[k] === cost[k - stride] + 1) {
      a[--i].changed = true;
    } else {
      b[--j].changed = true;
    }
  }
  return {
    input: render(input, a, "del", esc),
    answers: answers.map((s, n) =>
      n === best ? render(s, b, "ins", esc) : esc(s),
    ),
  };
}
