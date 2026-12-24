import { choiceItems, identity, hintWords } from "./core.js";

export const multiChoiceLayout = matchMedia(
  "(min-width: 1024px) and (pointer: fine), " +
    "(min-width: 600px) and (min-height: 500px) and (any-pointer: coarse)",
);
const size = 6;
const feedbackMs = 3000;

// Keep the unanswered suffix in its original order, even for an out-of-order click.
export function advanceSlot(queue, cursor, index) {
  if (cursor !== index) queue.splice(cursor, 0, ...queue.splice(index, 1));
}

export function mountChoiceBoard(app, study, items, actions) {
  const {
    esc,
    type,
    star,
    example,
    fields,
    save,
    grade,
    finish,
    single,
    pause,
    bindStars,
    complete,
  } = actions;
  const byId = new Map(items.map((item) => [identity(item), item]));
  const [prompt, answer] =
    study.direction === "en-ja" ? ["en", "ja"] : ["ja", "en"];
  const fresh = !study.board;
  const board = (study.board ??= { slots: Array(size).fill(null), active: 0 });
  const { slots } = board;
  const { config } = study;
  const pending = (slot) => slot && !slot.result;
  const focusNext = () => {
    if (!pending(slots[board.active])) board.active = slots.findIndex(pending);
  };
  function fill(i) {
    const visible = new Set(slots.map((s) => s?.id));
    const item = study.queue
      .slice(study.index, study.index + size)
      .find((x) => !visible.has(identity(x)));
    if (!item) return;
    const options = choiceItems(item, items, study.direction, config).map(
      identity,
    );
    slots[i] = { id: identity(item), options, elapsed: 0, hints: 0 };
  }
  for (let i = 0; i < size; i++) if (!slots[i]) fill(i);
  if (fresh && slots[0]) {
    slots[0].elapsed = study.elapsed;
    slots[0].hints = study.hints;
  }
  // Deadlines are local to the visible board. Only the remaining duration is
  // saved, so a pause or reload does not consume a tile's review time.
  const now = performance.now();
  const expires = slots.map((slot) => (slot?.result ? now + slot.left : 0));
  if (!study.paused) study.lastTick = now;
  focusNext();

  const guide = matchMedia("(pointer: coarse)").matches
    ? "好きな順にタップ"
    : "枠を選択して 1〜4 キーでも回答できます";
  app.innerHTML = `<div class="learning multi-choice">
    <div class="multi-head">
      <a class="detail-back" href="#hub/home" aria-label="中断してホームへ">‹ 戻る</a>
      <h1>4択練習</h1><strong class="multi-count"></strong>
      <span class="multi-guide">${study.paused ? "一時停止中" : guide}</span>
      <button id="one-at-time">1問ずつ</button>
      <button id="pause">${study.paused ? "再開" : "一時停止"}</button>
      <button id="finish">終了して結果へ</button>
    </div>
    <progress aria-label="回答済み" max="${study.queue.length}"></progress>
    <div class="multi-grid">${slots.map((_, i) => `<section class="multi-tile" data-slot="${i}"></section>`).join("")}</div>
  </div>`;
  const root = app.querySelector(".multi-choice");
  const cards = [...root.querySelectorAll(".multi-tile")];
  const disabled = study.paused ? "disabled" : "";
  const verdicts = {
    correct: "正解",
    incorrect: "不正解",
    skip: "スキップ",
    timeout: "時間切れ",
  };
  function draw(i) {
    const card = cards[i],
      slot = slots[i];

    card.dataset.result = slot?.result || "";
    card.style.removeProperty("--review-left");
    card.setAttribute("aria-label", "問題枠 " + (i + 1));
    card.classList.toggle("empty-tile", !slot);
    if (!slot) {
      card.innerHTML = "<span>✓ 回答済み</span>";
      return;
    }
    const item = byId.get(slot.id);
    card.dataset.kind = item.kind;
    const label = type(item) + " " + item.number;
    card.innerHTML = `<div class="multi-meta">
        <b>${i + 1}</b><span>${label}</span>
        <small class="multi-timer"></small>
        ${star(item, label + "のお気に入り")}</div>
      <div class="multi-body">
        <h2>${esc(item[prompt])}</h2>
        ${slot.result ? feedback(slot, item) : question(slot)}
      </div>`;
  }
  function question(slot) {
    return `<div class="multi-hint"></div><div class="multi-options">
      ${slot.options
        .map(
          (id, n) => `<button data-choice="${n}" ${disabled}>
        <span aria-hidden="true">${n + 1}</span>${esc(byId.get(id)[answer])}</button>`,
        )
        .join("")}
      </div><div class="multi-foot"><button data-unknown ${disabled}>わからない</button>
      <button data-skip ${disabled}>スキップ</button></div>`;
  }
  function feedback(slot, item) {
    const extra = item.kind === "word" ? fields(item) : "";
    return `<div class="multi-solution" role="status">
      <strong>${verdicts[slot.result]}</strong><b>${slot.result === "correct" ? "" : "答え　"}${esc(item[answer])}</b>
      </div>${example(item)}
      <div class="multi-pairs">${slot.options
        .map((id) => {
          const x = byId.get(id);
          const mark = id === slot.id ? "✓" : id === slot.picked ? "×" : "";
          return `<div data-mark="${mark}"><span>${mark} ${esc(x[answer])}</span><span>${esc(x[prompt])}</span></div>`;
        })
        .join("")}</div>
      ${extra ? `<dl class="multi-extra">${extra}</dl>` : ""}`;
  }
  function sync() {
    root.querySelector("progress").value = study.index;
    root.querySelector(".multi-count").textContent =
      study.index + " / " + study.queue.length + " 問";
    root.querySelector("#one-at-time").disabled =
      study.index === study.queue.length;
    cards.forEach((card, i) => {
      card.classList.toggle("active-tile", board.active === i);
      const slot = slots[i];
      if (!slot) return;
      const badge = card.querySelector(".multi-timer");
      if (slot.result) {
        badge.textContent = "あと" + Math.ceil(slot.left / 1000) + "秒";
        card.style.setProperty("--review-left", slot.left / feedbackMs);
        return;
      }
      const active = board.active === i;
      badge.textContent = active
        ? config.timer
          ? "残り " + Math.max(0, Math.ceil(config.limit - slot.elapsed)) + "秒"
          : "選択中"
        : "";
      const hint = card.querySelector(".multi-hint");
      if (slot.hints)
        hint.textContent =
          "ヒント　" +
          hintWords(byId.get(slot.id)[answer], answer)
            .slice(0, slot.hints)
            .join(" ");
    });
  }
  function activate(i) {
    if (study.paused || !pending(slots[i]) || board.active === i) return;
    board.active = i;
    sync();
  }
  let submitting = false;
  const scheduled = new Set();
  // Distinct mouse clicks can arrive before IndexedDB finishes the first write.
  const responses = [];
  function respond(i, picked, result) {
    if (study.paused || scheduled.has(i) || !pending(slots[i])) return;
    scheduled.add(i);
    responses.push({ i, picked, result });
    if (!submitting) void flush();
  }
  async function flush() {
    submitting = true;
    while (responses.length) {
      const { i, picked, result } = responses.shift();
      await record(i, picked, result);
      scheduled.delete(i);
    }
    submitting = false;
  }
  async function record(i, picked, result) {
    const slot = slots[i];
    if (!pending(slot)) return;
    const item = byId.get(slot.id);
    const correctness =
      result || (picked === slot.id ? "correct" : "incorrect");
    const recorded = await grade(
      item,
      byId.get(picked)?.[answer] || "",
      correctness,
      slot.hints,
    );
    if (!recorded) return;
    Object.assign(slot, { result: correctness, picked, left: feedbackMs });
    expires[i] = performance.now() + feedbackMs;
    focusNext();
    if (root.isConnected) {
      draw(i);
      bindStars();
      sync();
    }
    save();
  }
  root.querySelector("#finish").onclick = finish;
  root.querySelector("#one-at-time").onclick = single;
  root.querySelector("#pause").onclick = pause;
  for (const [i, card] of cards.entries()) {
    draw(i);
    card.onfocusin = (e) => {
      if (e.target.matches(":focus-visible")) activate(i);
    };
    card.onclick = (e) => {
      const b = e.target.closest("button");
      if (!b) return activate(i);
      if (b.hasAttribute("data-choice"))
        respond(i, slots[i].options[Number(b.dataset.choice)]);
      if (b.hasAttribute("data-unknown")) respond(i);
      if (b.hasAttribute("data-skip")) respond(i, null, "skip");
    };
  }
  bindStars();
  sync();
  save();
  return {
    tick(delta) {
      if (study.paused || !root.isConnected) return;
      const now = performance.now();
      let changed = false;
      slots.forEach((s, i) => {
        if (!s?.result) return;
        s.left = expires[i] - now;
        if (s.left > 0) return;
        slots[i] = null;
        fill(i);
        draw(i);
        changed = true;
      });
      if (changed) {
        if (!slots.some(Boolean)) return complete();
        focusNext();
        bindStars();
        save();
      }
      const s = slots[board.active];
      if (pending(s) && !submitting) {
        s.elapsed += delta;
        if (config.hints && s.elapsed >= config.hintStart) {
          s.hints = Math.min(
            hintWords(byId.get(s.id)[answer], answer).length,
            1 +
              Math.floor((s.elapsed - config.hintStart) / config.hintInterval),
          );
        }
        if (config.timer && s.elapsed >= config.limit)
          respond(board.active, null, "timeout");
      }
      sync();
    },
  };
}
