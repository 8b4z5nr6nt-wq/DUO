// One answer's self-assessment drives review scheduling. Mastery accumulates
// actual correct answers for the same material across formats and directions.
export const maxLevel = 5;
export const levelLabels = [
  "未学習・正解なし",
  "Lv.1",
  "Lv.2",
  "Lv.3",
  "Lv.4",
  "Lv.5",
];
export const levelColors = [
  "#c9d4d4",
  "#b7e1d3",
  "#86cab4",
  "#48ac95",
  "#168679",
  "#075c55",
];
export const level = (stats) => Math.min(maxLevel, stats?.correct ?? 0);
export const levelLabel = (stats) =>
  !stats ? "未学習" : level(stats) ? levelLabels[level(stats)] : "0 / 5";

export function outcome(attempt) {
  if (attempt.inputMode === "card" && attempt.correctness === "unknown")
    return attempt.rating === 2 ? "correct" : "incorrect";
  return attempt.correctness;
}

export function tally(previous, correct) {
  return {
    correct: (previous?.correct ?? 0) + Number(correct === true),
    total: (previous?.total ?? 0) + Number(correct != null),
  };
}

export function masteryIndex(state = {}) {
  const index = new Map();
  // Use the answer log, including retries, so old backups need no conversion.
  const directions = new Map();
  for (const session of state.sessions ?? []) {
    for (const attempt of session.attempts) {
      const key = `${attempt.kind}:${attempt.number}:${session.direction}`;
      const result = outcome(attempt);
      directions.set(
        key,
        tally(
          directions.get(key),
          result === "unknown" ? null : result === "correct",
        ),
      );
    }
  }
  for (const [key, record] of Object.entries(state.records ?? {})) {
    const id = key.slice(0, key.lastIndexOf(":"));
    const stats = directions.get(key) ?? {
      correct: Math.max(
        0,
        (record.attempts ?? Number(record.rating === 2)) -
          (record.mistakes ?? 0),
      ),
      total: record.attempts ?? 1,
    };
    const previous = index.get(id);
    index.set(id, {
      correct: stats.correct + (previous?.correct ?? 0),
      total: stats.total + (previous?.total ?? 0),
    });
  }
  for (const a of state.attempts ?? []) {
    const id = "general:" + a.number;
    if (state.ratings?.[id] != null)
      index.set(id, tally(index.get(id), a.rating === 2));
  }
  for (const [id, rating] of Object.entries(state.ratings ?? {})) {
    if (!index.has(id))
      index.set(id, state.cardCounts?.[id] ?? tally(null, rating === 2));
  }
  return index;
}

export function masteryDetail(stats) {
  const count = level(stats);
  const rate = stats?.total
    ? `正答率 ${Math.round((100 * stats.correct) / stats.total)}%（${stats.correct}/${stats.total}）`
    : "";
  return `<div class="mastery-detail"><strong>習得度　${levelLabel(stats)}</strong><span>${rate}</span>
    <div aria-hidden="true">${Array.from({ length: maxLevel }, (_, i) => `<i class="${i < count ? "filled" : ""}"></i>`).join("")}</div>
    <small>正解ごとに1段階アップ。5回正解で習得です。</small></div>`;
}

export function levelCounts(items, index, id) {
  const counts = levelLabels.map(() => 0);
  for (const item of items) counts[level(index.get(id(item)))]++;
  return counts;
}

// Exponential race: weighted sampling without replacement. Unseen items
// start halfway between a perfect score and a zero score.
export function priorityOrder(items, index, id, random = Math.random) {
  return items
    .map((item) => {
      const stats = index.get(id(item));
      const accuracy = stats?.total ? stats.correct / stats.total : 0.5;
      const weight = 1 + 0.2 * (1 - accuracy);
      return { item, priority: -Math.log1p(-random(item)) / weight };
    })
    .sort((a, b) => a.priority - b.priority)
    .map((entry) => entry.item);
}
