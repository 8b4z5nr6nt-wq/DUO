// The range is one-based for assistive technology. The list uses zero-based
// offsets so gaps and duplicate printed numbers never create dead positions.
export function positionScale(root, onSelect, onStudy) {
  root.innerHTML = `
    <div class="scale-info"><strong></strong><button type="button" aria-haspopup="dialog" title="位置を指定"></button></div>
    <div class="scale-controls">
      <button type="button" aria-label="1件戻る">‹</button>
      <div class="scale-track">
        <div class="scale-marks" aria-hidden="true"></div>
        <i aria-hidden="true"></i>
        <input type="range" min="1" step="1" aria-label="教材の位置">
      </div>
      <button type="button" aria-label="1件進む">›</button>
    </div>
    <dialog class="catalog-options" aria-label="位置を指定"><form>
      <label>一覧の何件目に移動しますか？<input required type="number" inputmode="numeric" min="1" step="1"></label>
      <output></output><span class="scale-example"></span>
      <button type="button">閉じる</button><button type="submit" class="primary">移動</button>
      ${onStudy ? '<button type="submit" class="start-here"></button>' : ""}
    </form></dialog>`;
  const get = (s) => root.querySelector(s);
  const range = get("input");
  const [back, next] = root.querySelectorAll(".scale-controls button");
  const name = get("strong"),
    jump = get(".scale-info button");
  const dialog = get("dialog"),
    field = get("dialog input");
  let size = 0,
    describe,
    promptAt,
    preview;
  function select(index) {
    clearTimeout(preview);
    if (root.isConnected && index >= 0 && index < size) onSelect(index);
  }
  back.onclick = () => select(range.valueAsNumber - 2);
  next.onclick = () => select(range.valueAsNumber);
  function previewDestination() {
    const index = field.valueAsNumber - 1;
    const valid = field.validity.valid;
    get("output").textContent = valid
      ? describe(index)
      : `1〜${size}の整数を入力してください`;
    get(".scale-example").textContent = valid ? promptAt(index) : "";
    if (onStudy) {
      const button = get(".start-here");
      button.disabled = !valid;
      button.textContent = valid
        ? `ここから${Math.min(size - index, 10)}件を学習`
        : "ここから学習";
    }
  }
  field.oninput = previewDestination;
  jump.onclick = () => {
    field.value = range.value;
    previewDestination();
    dialog.showModal();
    field.select();
  };
  get("dialog button").onclick = () => dialog.close();
  get("form").onsubmit = (event) => {
    event.preventDefault();
    dialog.close();
    const index = field.valueAsNumber - 1;
    select(index);
    if (event.submitter?.matches(".start-here")) onStudy(index);
  };
  // The thumb and label follow the finger, without rebuilding rows on every tick.
  range.oninput = () => {
    const index = range.valueAsNumber - 1;
    paint(index);
    name.textContent += " · " + promptAt(index);
    clearTimeout(preview);
    preview = setTimeout(() => select(range.valueAsNumber - 1), 80);
  };
  range.onchange = () => select(range.valueAsNumber - 1);
  function paint(index) {
    const label = describe(index);
    name.textContent = label;
    const pos =
      (index + 1).toLocaleString("ja") + " / " + size.toLocaleString("ja");
    jump.textContent = pos + " ↗";
    jump.setAttribute("aria-label", "位置を指定 " + pos);
    range.setAttribute("aria-valuetext", label + "、" + pos);
    back.disabled = index === 0;
    next.disabled = index === size - 1;
    root.style.setProperty("--position", (100 * index) / (size - 1) + "%");
  }
  return (length, index, label, prompt) => {
    clearTimeout(preview);
    root.hidden = length < 2;
    if (root.hidden) return;
    describe = label;
    promptAt = prompt;
    if (size !== length) {
      size = length;
      range.max = field.max = size;
      const steps = Math.min(size - 1, 50);
      const ticks = [];
      for (let i = 0; i <= steps; i++) {
        const tick = document.createElement("b");
        tick.style.left = (100 * i) / steps + "%";
        const endpoint = i === 0 || i === steps;
        if (endpoint || i % 5 === 0) tick.className = "major";
        if (
          endpoint ||
          (steps === 50 && i % 10 === 0 && size <= 9999) ||
          steps <= 5
        )
          tick.textContent = 1 + Math.round((i * (size - 1)) / steps);
        ticks.push(tick);
      }
      get(".scale-marks").replaceChildren(...ticks);
    }
    range.value = index + 1;
    paint(index);
  };
}

// Follow vertical reading too. Preserve an explicit jump (including near the
// page edges) until the reader changes the scroll position.
export function followRows(list, selector, onRow) {
  let pinned = list.scrollTop;
  list.addEventListener("scroll", () => {
    if (Math.abs(pinned - list.scrollTop) < 1) return;
    const rows = list.querySelectorAll(selector);
    if (!rows.length) return;
    const mid = list.getBoundingClientRect().top + list.clientHeight / 2;
    let index = 0;
    if (list.scrollTop + list.clientHeight >= list.scrollHeight - 1)
      index = rows.length - 1;
    else if (list.scrollTop > 1) {
      while (
        index < rows.length - 1 &&
        rows[index].getBoundingClientRect().bottom < mid
      )
        index++;
    }
    pinned = list.scrollTop;
    onRow(rows[index], index);
  });
  return () => {
    pinned = list.scrollTop;
  };
}
