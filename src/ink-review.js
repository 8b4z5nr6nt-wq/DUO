import { readInk } from "./ink-reader.js";
import { gradeInk, matchesInk } from "./ink-grading.js";

export function inkResultHTML() {
  return `<div class="ink-reading">
    <div role="status" aria-live="polite" class="ink-verdict">
      <strong id="ink-verdict">読み取り中…</strong><span id="ink-text"></span>
    </div>
    <button id="ink-edit" type="button" hidden>読み取りを修正</button>
    <form id="ink-correction" hidden>
      <input id="ink-revision" type="text" aria-label="読み取った文字" autocomplete="off" autocorrect="off" spellcheck="false" maxlength="2000">
      <button class="primary">再判定</button><button type="button" id="ink-cancel">戻る</button>
    </form>
    <p id="ink-advice" class="muted">端末内で自動判定します。先に自己採点もできます。</p>
  </div>`;
}

export function bindInkReview(app, study, item, onNext) {
  const get = (selector) => app.querySelector(selector);
  const root = get(".ink-reading");
  if (!root) return;
  const { drawing, direction, config } = study;
  const verdict = get("#ink-verdict"),
    text = get("#ink-text"),
    advice = get("#ink-advice");
  const edit = get("#ink-edit"),
    correction = get("#ink-correction"),
    input = get("#ink-revision");
  const next = get("#ink-next"),
    change = get("#ink-change"),
    dropdown = get("#correctness");
  const manual = app.querySelectorAll(
    '[data-pen-grade="correct"],[data-pen-grade="incorrect"]',
  );
  let reading = "",
    grade = "unknown",
    touched = false;

  function controls(auto) {
    next.hidden = change.hidden = !auto;
    for (const button of manual) button.hidden = auto;
  }
  function show(result) {
    grade = result.grade;
    const auto = grade !== "unknown";
    reading = result.text || "";
    root.dataset.result = grade;
    verdict.textContent = auto
      ? grade === "correct"
        ? "✓ 正解"
        : "不正解"
      : "自己採点";
    text.textContent = reading ? "読み取り　" + reading : "";
    edit.hidden = !reading;
    if (auto) {
      advice.textContent =
        grade === "incorrect" && direction === "en-ja"
          ? "登録された答えと表記が違います。意味が合っていれば判定を変更できます。"
          : "";
    } else {
      advice.textContent = result.unavailable
        ? "文字認識を利用できません。初回の読み込みには通信が必要です。"
        : "はっきり読み取れませんでした。筆跡を見て採点してください。";
    }
    advice.hidden = !advice.textContent;
    dropdown.value = grade;
    controls(auto);
  }

  next.onclick = () => onNext(grade, reading);
  change.onclick = () => {
    touched = true;
    controls(false);
    verdict.textContent = "自己採点";
    root.dataset.result = "unknown";
    dropdown.value = "unknown";
    advice.hidden = false;
    advice.textContent = "下のボタンで正解か不正解を選んでください。";
  };
  dropdown.addEventListener("change", () => {
    touched = true;
    controls(false);
    verdict.textContent = "自己採点";
    root.dataset.result = "unknown";
    advice.hidden = true;
  });
  edit.onclick = () => {
    touched = true;
    edit.hidden = true;
    correction.hidden = false;
    next.disabled = change.disabled = true;
    input.value = reading;
    input.focus();
  };
  get("#ink-cancel").onclick = () => {
    correction.hidden = true;
    next.disabled = change.disabled = false;
    edit.hidden = false;
  };
  correction.onsubmit = (e) => {
    e.preventDefault();
    const revision = input.value.trim();
    if (!revision) return;
    correction.hidden = true;
    next.disabled = change.disabled = false;
    show({
      text: revision,
      grade: matchesInk(revision, item, direction, config)
        ? "correct"
        : "incorrect",
    });
  };
  if (study.paused) {
    verdict.textContent = "一時停止中";
    advice.hidden = true;
    return;
  }
  readInk(drawing).then(({ lines, unavailable }) => {
    if (!root.isConnected || touched || study.drawing !== drawing) return;
    show(
      unavailable
        ? { grade: "unknown", unavailable }
        : gradeInk(lines, item, direction, config),
    );
  });
}
