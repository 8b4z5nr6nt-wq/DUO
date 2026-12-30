import { prepareInkReader } from "./ink-reader.js";
import { mountHandwriting } from "./handwriting.js";

const paths = {
  pen: "M4 16 16 4q4-3 5 2L8 20l-5 1z M14 6l4 4M4 16l4 4",
  eraser: "M10 20H7l-5-5 12-12 7 7-10 10h10M7 10l7 7",
  undo: "M9 5 3 11l6 6M3 11h10q8 0 8 8",
  redo: "M15 5l6 6-6 6m6-6H11q-8 0-8 8",
  clear: "M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4 0v-7",
  touch:
    "M9 12V4a2 2 0 0 1 4 0v6l6 1q2 0 2 3l-1 6q0 1-2 1h-7l-7-8q-1-3 2-2l3 2",
};

export function notebook(disabled) {
  const tool = (name, label, caption, toggle = false) =>
    `<button id="ink-${name}" type="button" aria-label="${label}" title="${label}" ${toggle ? 'aria-pressed="false"' : ""} ${disabled}>
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>
      <span>${caption}</span></button>`;
  return `<div class="ink-tools" role="group" aria-label="手書きツール">
    ${tool("pen", "ペン", "ペン", true)}
    ${tool("eraser", "消しゴム", "消しゴム", true)}
    ${tool("undo", "ひとつ戻す", "戻す")}
    ${tool("redo", "やり直す", "進む")}
    ${tool("clear", "すべて消す", "全消し")}
    ${tool("touch", "指で書く", "指で書く", true)}
    </div>
    <div class="ink-page" data-no-swipe>
      <canvas id="handwriting-answer" aria-label="手書きの回答欄" aria-describedby="ink-status" aria-disabled="${!!disabled}" class="handwriting-canvas">手書きに対応していない場合はキーボードに切り替えてください。</canvas>
      <span id="ink-status" role="status"></span>
    </div>`;
}

// Keep the preference across questions, but never lock out a touch-only user
// who opens the app on another device.
let finger = true;
let detectedPen = false;
export function bindNotebook(form, { drawing, disabled, onCommit, onLimit }) {
  const el = (name) => form.querySelector("#ink-" + name);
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
      if (!drawing.strokes.length && value.strokes.length) prepareInkReader();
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
