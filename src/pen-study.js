import { prepareInkReader } from "./ink-reader.js";
import { emptyDrawing, mountHandwriting } from "./handwriting.js";

const paths = {
  pen: "M4 16 16 4q4-3 5 2L8 20l-5 1z M14 6l4 4M4 16l4 4",
  eraser: "M10 20H7l-5-5 12-12 7 7-10 10h10M7 10l7 7",
  undo: "M9 5 3 11l6 6M3 11h10q8 0 8 8",
  redo: "M15 5l6 6-6 6m6-6H11q-8 0-8 8",
  clear: "M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4 0v-7",
  touch:
    "M9 12V4a2 2 0 0 1 4 0v6l6 1q2 0 2 3l-1 6q0 1-2 1h-7l-7-8q-1-3 2-2l3 2",
};

export function notebook(disabled, practice = false) {
  const prefix = practice ? "practice" : "ink";
  const tool = (name, label, caption, toggle = false) =>
    `<button id="${prefix}-${name}" data-tool="${name}" type="button" aria-label="${label}" title="${label}" ${toggle ? 'aria-pressed="false"' : ""} ${disabled}>
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>
      <span>${caption}</span></button>`;
  return `<div class="ink-tools" role="group" aria-label="${practice ? "練習用ツール" : "手書きツール"}">
    ${practice ? '<h3 id="practice-title">書き取り練習</h3>' : ""}
    ${tool("pen", "ペン", "ペン", true)}
    ${tool("eraser", "消しゴム", "消しゴム", true)}
    ${tool("undo", "ひとつ戻す", "戻す")}
    ${tool("redo", "やり直す", "進む")}
    ${tool("clear", "すべて消す", "全消し")}
    ${tool("touch", "指で書く", "指で書く", true)}
    </div>
    <div class="ink-page" data-no-swipe>
      <canvas id="${practice ? "practice" : "handwriting"}-answer" aria-label="${practice ? "書き取り練習欄" : "手書きの回答欄"}" aria-describedby="${prefix}-status" aria-disabled="${!!disabled}" class="handwriting-canvas">手書きに対応していない場合はキーボードに切り替えてください。</canvas>
      <span class="pen-page-status" id="${prefix}-status" role="status"></span>
    </div>`;
}

// Keep the preference across questions, but never lock out a touch-only user
// who opens the app on another device.
let finger = true;
let detectedPen = false;
export function bindNotebook(
  form,
  { drawing, disabled, onCommit, onLimit, practice = false },
) {
  const el = (name) =>
    form.querySelector((practice ? "#practice-" : "#ink-") + name);
  const canvas = form.querySelector("canvas");
  let erasing = false;
  const editor = mountHandwriting(canvas, {
    drawing,
    disabled,
    onLimit,
    allowTouch: finger,
    onPen() {
      if (detectedPen) return;
      detectedPen = true;
      setTouch(false);
    },
    onCommit(value) {
      if (!practice && !drawing.strokes.length && value.strokes.length)
        prepareInkReader();
      drawing = value;
      if (!drawing.strokes.length && erasing) setTool(false);
      refresh();
      onCommit(drawing);
    },
  });

  function refresh() {
    const empty = !drawing.strokes.length;
    el("undo").disabled = disabled || !editor.canUndo();
    el("redo").disabled = disabled || !editor.canRedo();
    el("clear").disabled = disabled || empty;
    el("eraser").disabled = disabled || empty;
    el("pen").setAttribute("aria-pressed", String(!erasing));
    el("eraser").setAttribute("aria-pressed", String(erasing));
    el("touch").setAttribute("aria-pressed", String(finger));
    el("touch").querySelector("span").textContent = finger
      ? "指入力 ON"
      : "指入力 OFF";
    canvas.classList.toggle("erasing", erasing);
    el("status").textContent = disabled
      ? "一時停止中"
      : erasing
        ? "消したい線をなぞると、ひと筆ずつ消せます"
        : empty && practice
          ? "練習の筆跡は採点・保存されません。"
          : empty
            ? finger
              ? "ペンや指で書くと自動判定します"
              : "ペンで書くと自動判定します"
            : "";
  }
  function setTouch(value) {
    finger = value;
    editor.setAllowTouch(value);
    refresh();
  }
  function setTool(value) {
    erasing = value;
    editor.setEraser(value);
    refresh();
  }
  el("touch").onclick = () => setTouch(!finger);
  el("pen").onclick = () => setTool(false);
  el("eraser").onclick = () => setTool(!erasing);
  el("undo").onclick = editor.undo;
  el("redo").onclick = editor.redo;
  el("clear").onclick = editor.clear;
  refresh();
  return editor;
}

// A review may be remounted when paused. Keep practice ink out of the
// session, draft, and OCR input, and let it expire with this submission.
const practiceSheets = new WeakMap();

export function practiceHTML(answers, paused, submitted) {
  return `<div class="pen-comparison">
    <div class="pen-reference">
      <div class="pen-solution"><strong>正解</strong><div>${answers.join("<br>")}</div></div>
      <button type="button" id="practice-jump" aria-controls="practice-answer" aria-expanded="false">広く練習</button>
    </div>
    <div class="pen-submitted">${submitted}</div>
    <section class="pen-practice" aria-labelledby="practice-title">
      ${notebook(paused ? "disabled" : "", true)}
    </section>
  </div>`;
}

export function bindPractice(sheet, submission, disabled, onLimit) {
  const practice = sheet.querySelector(".pen-practice");
  const comparison = sheet.querySelector(".pen-comparison");
  const jump = sheet.querySelector("#practice-jump");
  jump.onclick = () => {
    const expanded = comparison.classList.toggle("expanded");
    jump.setAttribute("aria-expanded", String(expanded));
    jump.textContent = expanded ? "回答に戻る" : "広く練習";
    sheet.scrollTop = expanded
      ? sheet.scrollTop +
        comparison.getBoundingClientRect().top -
        sheet.getBoundingClientRect().top -
        sheet.clientTop -
        parseFloat(getComputedStyle(sheet).paddingTop)
      : 0;
  };
  return bindNotebook(practice, {
    practice: true,
    disabled,
    drawing: practiceSheets.get(submission) ?? emptyDrawing(),
    onCommit: (drawing) => practiceSheets.set(submission, drawing),
    onLimit,
  });
}
