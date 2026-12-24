import { courses } from "./library-model.js";

// Keep the same native slider throughout a gesture, including when the results
// change. Its first stop clears just the section, preserving other filters.
export function sectionScale(root, course, onSelect) {
  root.innerHTML = `
    <div class="scale-info"><strong></strong><span></span></div>
    <div class="scale-controls">
      <button type="button" aria-label="前の区分へ">‹</button>
      <div class="scale-track">
        <div class="scale-marks" aria-hidden="true"></div>
        <i aria-hidden="true"></i>
        <input type="range" min="0" step="1" aria-label="セクション・分類で絞り込み">
      </div>
      <button type="button" aria-label="次の区分へ">›</button>
    </div>`;
  const range = root.querySelector("input");
  const [back, next] = root.querySelectorAll("button");
  const marks = root.querySelector(".scale-marks");
  const name = root.querySelector("strong");
  const progress = root.querySelector("span");
  let options = [];
  let signature;
  function select(index) {
    if (options[index]) onSelect(options[index].id);
  }
  back.onclick = () => select(range.valueAsNumber - 1);
  next.onclick = () => select(range.valueAsNumber + 1);
  // Track the finger immediately. Avoid rebuilding dozens of rows for every
  // intermediate tick, but preview results on a pause and commit on release.
  let preview;
  const commit = () => {
    clearTimeout(preview);
    if (root.isConnected) select(range.valueAsNumber);
  };
  range.oninput = () => {
    paint(range.valueAsNumber);
    clearTimeout(preview);
    preview = setTimeout(commit, 80);
  };
  range.onchange = commit;
  function paint(index) {
    const group = options[index];
    const label =
      course === "all" && group.id
        ? courses[group.cid].name + " · " + group.label
        : group.label;
    name.textContent = label;
    progress.textContent =
      "習得 " +
      group.done.toLocaleString("ja") +
      " / " +
      group.count.toLocaleString("ja");
    range.setAttribute("aria-valuetext", label);
    const max = options.length - 1;
    back.disabled = index === 0;
    next.disabled = index === max;
    root.style.setProperty("--position", (100 * index) / max + "%");
  }
  return (groups, selected) => {
    clearTimeout(preview);
    options = groups;
    const max = options.length - 1;
    root.hidden = max < 2 && !selected;
    if (root.hidden) return;
    const index = options.findIndex((g) => g.id === selected);
    range.max = max;
    range.value = index;
    paint(index);

    const key = options.map((g) => g.id).join("|");
    if (key === signature) return;
    signature = key;
    // Dense libraries keep every logical stop, but sample the decorative marks.
    const steps = Math.min(max, 60);
    const interval = steps <= 6 ? 1 : steps <= 24 ? 5 : 10;
    const numeric = options
      .slice(1)
      .every((g) => /^セクション \d+$/.test(g.label));
    const ticks = [];
    for (let i = 0; i <= steps; i++) {
      const tick = document.createElement("b");
      tick.style.left = (100 * i) / steps + "%";
      const endpoint = i === 0 || i === steps;
      if (endpoint || i % 5 === 0) tick.className = "major";
      if (endpoint || (i % interval === 0 && steps - i >= steps / 9)) {
        const n = Math.round((i * max) / steps);
        tick.textContent =
          n === 0
            ? "全"
            : numeric
              ? options[n].label.replace(/^セクション /, "")
              : n;
      }
      ticks.push(tick);
    }
    marks.replaceChildren(...ticks);
  };
}
