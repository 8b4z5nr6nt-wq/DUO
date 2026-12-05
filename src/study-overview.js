import { day } from "./core.js";

const paths = {
  scope: '<path d="m3 8 9-5 9 5-9 5zM3 12l9 5 9-5M3 16l9 5 9-5"/>',
  review: '<path d="M4 10a8 8 0 1 1 1 7M4 4v6h6"/>',
  daily: '<path d="m13 3-9 12h7l-1 6 10-13h-8z"/>',
  calendar:
    '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18m-14 4h3m3 0h3"/>',
};

export function actionRow(url, icon, label, value = "") {
  return `<a class="action-row" href="${url}"><svg viewBox="0 0 24 24" aria-hidden="true">${paths[icon]}</svg><strong>${label}</strong><small>${value}</small><i aria-hidden="true">›</i></a>`;
}

export function weekActivity(sessions) {
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = new Date();
    date.setDate(date.getDate() - 6 + i);
    return {
      date: day(date),
      weekday: "日月火水木金土"[date.getDay()],
      count: 0,
    };
  });
  const byDate = new Map(days.map((d) => [d.date, d]));
  for (const session of sessions)
    for (const attempt of session.attempts) {
      const d = byDate.get(day(attempt.at));
      if (d) d.count++;
    }
  return days;
}

export function weekBars(days, compact = false) {
  const max = Math.max(1, ...days.map((d) => d.count));
  return `<div class="week-bars${compact ? " compact" : ""}" ${compact ? 'aria-hidden="true"' : 'role="list" aria-label="日別の回答数"'}>${days
    .map(
      (d) =>
        `<div ${compact ? "" : `role="listitem" aria-label="${d.date}: ${d.count}問"`}><span>${compact ? "" : d.count}</span><i style="--height:${Math.round((100 * d.count) / max)}%"></i><small>${compact ? "" : d.weekday}</small></div>`,
    )
    .join("")}</div>`;
}

export function ring(percent, center, label) {
  return `<div class="goal-figure"><svg viewBox="0 0 120 120" role="img" aria-label="${label}"><circle class="goal-track" cx="60" cy="60" r="50"/><circle class="goal-fill" cx="60" cy="60" r="50" pathLength="100" stroke-dasharray="${percent} 100" style="opacity:${percent ? 1 : 0}"/></svg><span aria-hidden="true"><strong>${center}</strong></span></div>`;
}
