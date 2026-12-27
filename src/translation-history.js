export const tenLimit = 10;
const dayMs = 86400000;
// Japan is UTC+9. The study date rolls over at 06:00 JST (21:00 UTC).
const shift = 3 * 3600000;
export const tenDate = (time = Date.now()) =>
  new Date(time + shift).toISOString().slice(0, 10);
export const untilTenReset = (time = Date.now()) =>
  dayMs - ((time + shift) % dayMs);

export function readTen(raw) {
  const invalid = () => Error("「今日の10問」の学習履歴を確認してください。");
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw invalid();
  const result = {};
  for (const [date, entries] of Object.entries(raw)) {
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !Array.isArray(entries) ||
      !entries.length ||
      entries.length > tenLimit
    )
      throw invalid();
    result[date] = entries.map((item) => {
      if (
        !Number.isInteger(item?.choice) ||
        item.choice < 0 ||
        item.choice > 3 ||
        !Number.isSafeInteger(item.at) ||
        Math.abs(item.at) > 8.63e15 ||
        tenDate(item.at) !== date
      )
        throw invalid();
      return { choice: item.choice, at: item.at };
    });
  }
  return result;
}

// The date and position uniquely identify a question on all devices. If two
// offline attempts overlap, keep the first, with a stable tie breaker.
export function mergeTen(left = {}, right = {}) {
  const merged = { ...left };
  for (const [date, entries] of Object.entries(right)) {
    const answers = [...(left[date] || [])];
    entries.forEach((a, i) => {
      const b = answers[i];
      if (!b || a.at < b.at || (a.at === b.at && a.choice < b.choice))
        answers[i] = a;
    });
    merged[date] = answers;
  }
  return merged;
}

export function recordTen(meta, date, index, choice, at = Date.now()) {
  const answers = meta.translations?.[date] || [];
  if (
    date !== tenDate(at) ||
    index !== answers.length ||
    index >= tenLimit ||
    !Number.isInteger(choice) ||
    choice < 0 ||
    choice > 3
  )
    return null;
  return {
    ...meta,
    translations: {
      ...meta.translations,
      [date]: [...answers, { choice, at }],
    },
  };
}
