import { advanceSlot, multiChoiceLayout, mountChoiceBoard } from "./choice-board.js";
import { itemMatcher } from "./catalog-model.js";
import { positionScale, followRows } from "./position-scale.js";
import { icon } from "./interface-icons.js";
import { level, levelLabel, levelLabels, levelColors, levelCounts, masteryDetail, masteryIndex, maxLevel, outcome, priorityOrder } from "./mastery.js";
import { spellingFeedback } from "./spelling-feedback.js";
import { spellingHTML, bindSpelling } from "./spelling.js";
import { actionRow, ring, weekActivity, weekBars } from "./study-overview.js";
import { modeIcon, chips, sheet, bindSheets } from "./setup-controls.js";
import { screenPages } from "./screen-pages.js";
import {
  answerScaffold,
  scaffoldAnswer,
  dailyWords,
  cardWordSegments,
  sentenceWords,
  wordInSentence,
  wordExample,
} from "./study-tools.js";
import {
  nextQuiz,
  schedulePresets,
  applyScheduleRange,
} from "./schedule.js";
import { prepareImport, applyImport } from "./materials.js";
import { bindCardSwipe, bindCardTap, showCardAnswer } from "./swipe.js";
import { inkResultHTML, bindInkReview } from "./ink-review.js";
import { notebook, bindNotebook, practiceHTML, bindPractice } from "./pen-study.js";
import { emptyDrawing, hasInk, mountHandwriting } from "./handwriting.js";
import {
  defaults,
  matchScore,
  memoryRating,
  hintWords,
  choiceItems,
  canOfferChoices,
  emptyState,
  difference,
  key,
  identity,
  day,
  judge,
  nextRecord,
  selectItems,
  activeSelection,
  parseCSV,
  validateItems,
  validateBackup,
  validateSettings,
  mergeBackup,
  demoItems,
} from "./core.js";
import { librarySnapshot, storageMessage } from "./storage.js";
import { parseGeography } from "./geography.js";

export function createStudyApp(
  app,
  {
    storage,
    geography = false,
    prefix,
    esc,
    notify: showNotice,
    versionCard,
    setSaving,
  },
) {
  const ratings = ["覚えてない", "微妙", "覚えた"];
  const labels = geography
    ? {
        sentence: "理解問題",
        word: "用語",
        all: "すべて",
        question: "問題",
        answer: "答え",
      }
    : {
        sentence: "例文",
        word: "単語",
        all: "例文と単語",
        question: "英語",
        answer: "日本語",
      };
  const type = (i) => labels[i.kind];
  const isActive = () =>
    app.isConnected &&
    (geography
      ? location.hash.startsWith(prefix + "/") || location.hash === prefix
      : !location.hash.startsWith("#subject/") &&
        location.hash !== "#subjects");
  const href = (route) =>
    geography
      ? route === "home"
        ? prefix
        : prefix + "/" + route
      : "#" + route;
  const go = (route) => {
    if (!isActive()) return;
    if (
      ["quick", "resume", "test-range"].some(
        (command) =>
          location.hash === href(command) ||
          location.hash.startsWith(href(command) + "/"),
      )
    )
      location.replace(href(route));
    else location.hash = href(route);
  };
  const onLearn = (hash = location.hash) => hash === href("learn");
  const directions = geography ? ["en-ja"] : ["en-ja", "ja-en"];
  const directionLabel = (direction) =>
    geography
      ? "問題 → 答え"
      : direction === "en-ja"
        ? "英語 → 日本語"
        : "日本語 → 英語";
  const answerLanguage = (direction) =>
    !geography && direction === "ja-en" ? "en" : "ja";
  const notify = (...args) => {
    if (isActive()) showNotice(...args);
  };
  const fmt = (t) => new Date(t).toLocaleString("ja-JP");
  const $ = (s) => app.querySelector(s);
  let state,
    storageReady = false,
    busy = false,
    study = null,
    importPreview = null,
    lastResult = null;
  const browse = { kind: "sentence", position: 0, query: "" };
  let activeNavigation = null;
  let revealCurrentCard = null;
  let detailNavigationFocus = null;
  let handwritingEditor = null;
  let canvasControllers = [];
  function disposeCanvases() {
    for (const controller of canvasControllers) controller.destroy();
    canvasControllers = [];
    handwritingEditor = null;
  }
  function captureAnswer() {
    if (!study || study.phase !== "question") return;
    if (handwritingEditor) study.drawing = handwritingEditor.getDrawing();
    if ($("#answer")) {
      const slots = [...app.querySelectorAll("[data-answer-slot]")];
      if (slots.length) {
        study.symbolValues = slots.map((el) => el.value);
        study.answer = scaffoldAnswer(
          answerScaffold(answerText()),
          study.symbolValues,
        );
      } else study.answer = $("#answer").value;
    }
  }
  function drawingHTML(drawing, label, id = "") {
    return hasInk(drawing)
      ? `<canvas ${id ? `id="${id}"` : ""} class="handwriting-preview" role="img" aria-label="${label}" data-drawing="${esc(JSON.stringify(drawing))}">手書き回答の筆跡</canvas>`
      : '<p class="muted">（未回答）</p>';
  }
  function mountDrawingPreviews() {
    app.querySelectorAll("canvas[data-drawing]").forEach((canvas) => {
      canvasControllers.push(
        mountHandwriting(canvas, {
          drawing: JSON.parse(canvas.dataset.drawing),
          trimMargins: canvas.id === "handwriting-review",
          readOnly: true,
        }),
      );
    });
  }
  const defaultOptions = {
    kind: geography ? "all" : "sentence",
    direction: "en-ja",
    sections: "",
    sentences: "",
    words: "",
    filter: "all",
    order: "number",
    count: "",
    answerMode: "text",
    selectedIds: null,
  };
  let rangeDraft = null;
  let rangeBrowse = { kind: "sentence", position: 0, query: "" };
  let options = { ...defaultOptions };
  let pendingSetupSave = Promise.resolve();
  async function commit(change) {
    if (busy) {
      notify("保存中です。少し待ってから操作してください。");
      return false;
    }
    if (!storageReady) {
      notify(
        "端末の保存領域を利用できません。再読み込みしてから操作してください。",
      );
      return false;
    }
    busy = true;
    if (isActive()) setSaving(true);
    try {
      const candidate = structuredClone(state);
      change(candidate);
      await storage.save(candidate);
      state = candidate;
      notify("");
      return true;
    } catch (e) {
      notify(storageMessage(e));
      return false;
    } finally {
      busy = false;
      if (isActive()) setSaving(false);
    }
  }
  function link(route, label, primary = false) {
    return `<a class="button ${primary ? "primary" : ""}" href="${href(route)}">${label}</a>`;
  }
  function title(name, desc = "") {
    return `<h1>${name}</h1>${desc ? `<p class="muted">${desc}</p>` : ""}`;
  }
  function help() {
    return `<details><summary>iPhone・iPadで使う／オフライン確認</summary><p>SafariでHTTPS配信されたアプリを開き、初回読み込み後「オフライン準備完了」を確認します。共有ボタン →「ホーム画面に追加」で登録してください（機種・OSでメニューが異なります）。</p><p>機内モードにしてアプリを開き直し、検索・学習・履歴保存を確認してください。初回はオンライン接続が必要です。Safariのサイトデータ削除・端末の容量整理でデータが失われる場合があります。定期的にJSONバックアップを保存してください。端末間の同期は<a href="#hub/sync">アカウント同期</a>から設定できます。</p></details>`;
  }
  function reviewItems(direction) {
    return state.items.filter((item) => {
      const record = state.records[key(item, direction)];
      return record && (record.rating < 2 || record.due <= Date.now());
    });
  }
  function review() {
    const direction = directions.includes(options.direction) ? options.direction : directions[0];
    const choices = directions.map((value) => ({ value, items: reviewItems(value) }));
    const available = choices.filter(({items}) => items.length);
    const initial = available.find((choice) => choice.value === direction) || available[0];
    app.innerHTML = `<div class="subheading"><a class="detail-back" href="${href("home")}">‹ 戻る</a><h1>復習</h1></div>
      <section class="card review-overview"><h2>復習する問題</h2>
      <p class="muted">苦手な問題と復習期限を迎えた問題が対象です。</p>
      ${!initial ? "<p>今の復習対象はありません。</p>" : study ? `<p>途中の学習を終了すると復習を始められます。</p>${resumeLink()}` :
      `<div class="review-directions">${available.map(({value, items}) => `<button data-review-direction="${value}" class="${value === initial.value ? "primary" : ""}">${geography ? "復習を開始" : directionLabel(value) + "で復習"}（${items.length}問）</button>`).join("")}</div>`}</section>`;
    bindResume();
    for (const button of app.querySelectorAll("[data-review-direction]")) {
      button.onclick = async () => {
        const direction = button.dataset.reviewDirection;
        const items = reviewItems(direction);
        const run = { ...defaultOptions, kind: "all", direction, order: options.order,
          answerMode: options.answerMode, selectedIds: items.map(identity) };
        try { await startStudy(items, { ...state.settings, answerMode: run.answerMode }, run, true); }
        catch (e) { notify(e.message); }
      };
    }
  }
  function nextScheduledQuiz() {
    if (testPresets === schedulePresets)
      return geography ? null : nextQuiz(new Date());
    return testPresets
      .filter((p) => p.type === "weekly" && p.date >= day())
      .sort((a, b) => a.date.localeCompare(b.date))[0];
  }
  function schedule() {
    if (geography) { home(); return; }
    const next = nextScheduledQuiz();
    const row = (p) =>
      actionRow(
        href("setup/" + p.id),
        "calendar",
        esc(p.label),
        `${labels[p.kind || "sentence"]} ${p.start}〜${p.end}`,
      );
    app.innerHTML = `<div class="subheading"><a class="detail-back" href="${href("home")}">‹ 戻る</a><h1>学習予定</h1></div><div class="schedule-list">
      ${next ? `<h2>次の小テスト</h2>${row(next)}` : ""}
      <details ${next ? "" : "open"}><summary>小テスト一覧</summary>${testPresets
        .filter(
          (p) => p.type === "weekly" || (!p.type && p.id.startsWith("quiz-")),
        )
        .map(row)
        .join("")}</details>
      <details><summary>定期考査・実力テスト</summary>${testPresets
        .filter((p) =>
          p.type ? p.type !== "weekly" : !p.id.startsWith("quiz-"),
        )
        .map(row)
        .join("")}</details></div>`;
  }
  const dailyTitle = geography ? "復習10問" : "単語の復習10問";
  function home() {
    const days = weekActivity(state.sessions);
    const today = days.at(-1).count;
    const goal = state.settings.goal;
    const percent = Math.min(100, Math.round((today / goal) * 100));
    const reviewCount = new Set(
      directions.flatMap((dir) => reviewItems(dir).map(identity)),
    ).size;
    const savedSetup =
      state.settings.studyOptions && state.items.length && !study;
    const quiz = nextScheduledQuiz();
    app.innerHTML = `<div class="home-layout">
      ${title(geography ? "地理総合" : "ホーム")}
      <a href="${href("progress")}" class="card home-today" aria-label="今日の学習と直近7日の記録を開く">
        ${ring(percent, percent + "%", `今日 ${today}問 / 目標 ${goal}問`)}
        <div><h2>今日の学習</h2><p><strong>${today}</strong> / ${goal} 問</p><small>${today >= goal ? "目標達成" : `あと ${goal - today} 問`}</small></div>${weekBars(days, true)}</a>
      <section class="home-actions">${study ? resumeLink() : !state.items.length ? link("data", "データを登録する", true) : `<button class="primary" id="quick-start">${savedSetup ? "前回の設定で開始" : "学習を開始"}</button>`}</section>
      <div class="home-links">
      ${actionRow(href("setup"), "scope", "範囲・方法", `<span>${state.items.length} 件登録済み</span>`)}
      ${actionRow(href("review"), "review", "復習", reviewCount + " 問")}
      ${geography ? "" : actionRow("#hub/ten", "daily", "今日の10問", "英文和訳・4択")}
      ${actionRow(href("daily"), "daily", dailyTitle)}
      ${geography ? "" : actionRow(href("schedule"), "calendar", "学習予定", quiz?.date || "小テスト・考査")}
      </div></div>`;
    bindResume();
    if ($("#quick-start")) $("#quick-start").onclick = quickStart;
  }
  async function quickStart() {
    if (study) {
      resume();
      return;
    }
    try {
      const savedSetup = state.settings.studyOptions;
      const run =
        !savedSetup &&
        !state.items.some(
          (i) => options.kind === "all" || i.kind === options.kind,
        )
          ? { ...options, kind: "all" }
          : options;
      await startStudy(
        selectItems(state, run),
        {
          ...state.settings,
          answerMode: options.answerMode,
        },
        run,
      );
    } catch (e) {
      if (location.hash === href("quick")) {
        location.replace(href("setup"));
        window.addEventListener("hashchange", () => notify(e.message), {
          once: true,
        });
        return;
      }
      notify(e.message);
    }
  }
  function resume() {
    if (!study) {
      go("home");
      return;
    }
    study.paused = false;
    study.lastTick = performance.now();
    go("learn");
  }
  const resumeLink = () =>
    `<a class="button primary" id="resume-study" href="${href("learn")}">途中の学習を再開</a>`;
  function bindResume() {
    const resume = $("#resume-study");
    if (resume)
      resume.onclick = () => {
        study.paused = false;
        study.lastTick = performance.now();
      };
  }
  let testPresets = schedulePresets;
  const applyTest = (opts, id) => {
    const p = testPresets.find((t) => t.id === id);
    if (!p) return applyScheduleRange(opts, id);
    return {
      ...opts,
      kind: p.kind || "sentence",
      testKind: geography ? null : p.kind || "sentence",
      sections: "",
      selectedIds: null,
      sentences: p.kind === "word" ? "" : p.start + "-" + p.end,
      words: p.kind === "word" ? p.start + "-" + p.end : "",
    };
  };
  function scheduleField() {
    return !testPresets.length
      ? ""
      : `<label>予定表から範囲指定<select name="scheduleRange" id="schedule-range"><option value="" disabled>小テスト・考査を選択</option>${[
          [
            "小テスト",
            testPresets.filter((p) =>
              p.type ? p.type === "weekly" : p.id.startsWith("quiz-"),
            ),
          ],
          [
            "定期考査・実力テスト",
            testPresets.filter((p) =>
              p.type ? p.type !== "weekly" : !p.id.startsWith("quiz-"),
            ),
          ],
        ]
          .map(
            ([label, rows]) =>
              `<optgroup label="${label}">${rows.map((p) => `<option value="${p.id}">${esc(p.label)} · ${labels[p.kind || "sentence"]}${p.start}〜${p.end}</option>`).join("")}</optgroup>`,
          )
          .join("")}</select></label>`;
  }
  function setup(presetId, persistRange = false) {
    const catalog = history.state?.returnTo === "catalog";
    const source = geography ? "#hub/catalog/geography" : "#hub/catalog/en";
    const backToCatalog = history.state?.catalogSource === "#hub/catalog" ? "#hub/catalog" : source;
    const range = history.state?.catalogRange;
    if (catalog && Array.isArray(range)) {
      const registered = new Set(state.items.map(identity));
      const selectedIds = [...new Set(range)].filter(id => registered.has(id));
      if (!selectedIds.length || selectedIds.length !== range.length || range.length > 10000) {
        app.innerHTML = '<p>教材が変更されました。一覧で範囲を選び直してください。</p><a href="' + backToCatalog + '">一覧へ戻る</a>';
        return;
      }
      const kinds = new Set(selectedIds.map(id => id.split(":")[0]));
      options = { ...options, selectedIds, testKind: null, filter: "all", count: "",
        catalogOrder: true, order: history.state.fromHere ? "number" : options.order,
        kind: kinds.size === 1 ? [...kinds][0] : "all", sections: "", sentences: "", words: "" };
      history.replaceState({returnTo:"catalog",catalogSource:backToCatalog},"");
      persistRange = true;
    }
    const preset = testPresets.find((p) => p.id === presetId);
    if (preset) {
      options = applyTest(options, preset.id);
      history.replaceState({ returnTo: "schedule" }, "", href("setup"));
    }
    app.innerHTML =
      `<div class="subheading"><a class="detail-back" href="${catalog ? backToCatalog : history.state?.returnTo === "calendar" ? (/^[a-zA-Z0-9_-]+$/.test(history.state.testId || "") ? "#hub/test/" + history.state.testId : "#hub/calendar") : history.state?.returnTo === "schedule" ? href("schedule") : "#hub/study"}">‹ 戻る</a><h1>学習設定</h1></div>` +
      `${study ? `<p class="setup-resume">${resumeLink()}</p>` : ""}
      <form id="setup-form" class="paged-form">
        <section class="setup-basic">
          <fieldset class="mode-panel"><legend>学習方法</legend>
            <div class="mode-tiles">${[
              ["card", "カード形式", "自分で採点"],
              ["choice", "4択", multiChoiceLayout.matches ? "最大6問を同時表示" : "選んで回答"],
              ["text", "タイピング", "文字で入力"],
              ["handwriting", "手書き", "ペン・指で自動判定"],
            ]
              .map(
                ([mode, name, description]) =>
                  `<button type="button" data-format="${mode}" aria-pressed="false" aria-labelledby="mode-${mode}" aria-describedby="desc-${mode}">
                    ${modeIcon(mode)}
                    <span class="mode-label" id="mode-${mode}">${name}</span>
                    <small id="desc-${mode}">${description}</small>
                    <i aria-hidden="true"></i>
                  </button>`,
              )
              .join("")}</div>
          </fieldset>
          <div class="setup-preferences">
          <div class="setup-pair"><div><strong>種類</strong><input type="hidden" name="kind">${chips(
            "kind",
            [
              ["sentence", labels.sentence],
              ["word", labels.word],
              ["all", "両方"],
            ],
            "種類",
          )}</div>
          <input type="hidden" name="direction" value="en-ja">${geography ? "" : '<div><strong>出題方向</strong><button type="button" id="direction-toggle"><span>英</span><b>→</b><span>日</span></button></div>'}</div>
          <button type="button" class="setting-row" data-open-sheet="range-sheet">${icon("book")}<strong>学習範囲</strong><span id="range-summary"></span><i aria-hidden="true">›</i></button>
          <div><strong>問題数</strong>${chips(
            "count",
            [
              ["10", "10問"],
              ["20", "20問"],
              ["50", "50問"],
              ["", "全問"],
              ["custom", "自由入力"],
            ],
            "問題数",
          )}<label id="custom-count" hidden>問題数（空欄は全問）<input type="number" name="count" min="1" max="10000" placeholder="全問"></label></div>
          <div class="setup-pair"><label>絞り込み<select name="filter"><option value="all">登録済みすべて</option><option value="weak">苦手</option><option value="due">復習期限</option><option value="favorite">お気に入り</option></select></label><div><strong>出題順</strong><input type="hidden" name="order">${chips(
            "order",
            [
              ["number", "番号順"],
              ["random", "ランダム"],
            ],
            "出題順",
          )}</div></div>
          <button type="button" class="setting-row" data-open-sheet="options-sheet">${icon("controls")}<strong>詳細設定</strong><span id="timing-summary"></span><i aria-hidden="true">›</i></button>
          </div>
        </section>
        ${sheet("range-sheet", "学習範囲", `<button type="button" id="clear-range">全範囲に戻す</button>${scheduleField()}<div class="grid"><label>${labels.sentence}番号<input name="sentences" placeholder="例: 1-20"></label><label>${labels.word}番号<input name="words" placeholder="例: 1-50"></label></div><p id="range-feedback" class="muted" role="status"></p><button type="button" id="choose-range">一覧から個別に選択</button>`)}
        ${sheet("options-sheet", "詳細設定", `<fieldset><legend>タイマー・ヒント</legend>${timingFields(state.settings)}</fieldset><label>回答方法<select name="answerMode" aria-label="回答方法"><option value="text">タイピング</option><option value="scribble">スクリブル（iPadで文字変換・自動採点）</option><option value="choice">4択問題</option><option value="card">カード形式</option><option value="handwriting">手書きノート（Apple Pencil・指で自動判定）</option></select></label><details><summary>回答方法のヘルプ</summary><p>ランダムでは正答率が低い問題を少し優先します。4択には別解や重複を除いた誤答候補が3件必要です。手書きはノートの筆跡を端末内で自動判定します。初回に約29 MBを読み込みます。読み取りが難しい場合は自己採点できます。スクリブルはiPadで文字に変換し、自動採点します。</p></details><details><summary>設定のリセット</summary><button type="button" id="reset-study">学習設定を初期化</button></details>`)}
        <div class="study-startbar"><p id="target-count" aria-live="polite"></p><button class="primary" type="submit">${study ? "今の学習を終了して新しく開始" : "学習を開始"}${icon("play")}</button></div>
      </form>`;
    bindSheets($("#setup-form"));
    $("#reset-study").onclick = async () => {
      await pendingSetupSave;
      if (
        await commit((s) => {
          s.settings = structuredClone(defaults);
        })
      ) {
        options = { ...defaultOptions };
        if (history.state?.setupSheet) history.back();
        setup();
        notify(
          "学習設定を初期化しました。問題・履歴・復習予定は保持しています。",
          "success",
        );
      }
    };
    const form = $("#setup-form");
    for (const [k, v] of Object.entries(options))
      if (form.elements[k]) form.elements[k].value = v;
    function syncChoices() {
      form.elements.sentences.closest("label").hidden = form.elements.kind.value === "word";
      form.elements.words.closest("label").hidden = form.elements.kind.value === "sentence";
      const mode = form.elements.answerMode.value;
      for (const tile of form.querySelectorAll("[data-format]")) {
        const selected = mode === "scribble" ? "handwriting" : mode;
        tile.setAttribute("aria-pressed", String(tile.dataset.format === selected));
        if (tile.dataset.format === "handwriting") {
          tile.querySelector(".mode-label").textContent = mode === "scribble" ? "手書き入力" : "手書き";
          tile.querySelector("small").textContent = mode === "scribble" ? "スクリブル・自動採点" : "ペン・指で自動判定";
        }
      }
      const dir = $("#direction-toggle");
      if (dir) {
        const forward = form.elements.direction.value === "en-ja";
        dir.querySelector("b").textContent = forward ? "→" : "←";
        dir.setAttribute(
          "aria-label",
          forward ? "出題方向 英語から日本語" : "出題方向 日本語から英語",
        );
      }
      for (const chip of form.querySelectorAll("[data-field]")) {
        const field = form.elements[chip.dataset.field];
        const custom =
          chip.dataset.field === "count" && !$("#custom-count").hidden;
        chip.setAttribute(
          "aria-pressed",
          String(
            custom
              ? chip.dataset.value === "custom"
              : field.value === chip.dataset.value,
          ),
        );
      }
      $("#timing-summary").textContent =
        (form.elements.timer.checked
          ? form.elements.limit.value + "秒"
          : "時間制限なし") +
        " · " +
        (form.elements.hints.checked
          ? "ヒント " + form.elements.hintStart.value + "秒後"
          : "ヒントなし");
    }
    $("#custom-count").hidden = ["", "10", "20", "50"].includes(
      String(options.count),
    );
    form.addEventListener("click", (event) => {
      const button = event.target.closest(
        "[data-format], #direction-toggle, [data-field]",
      );
      if (!button) return;
      const key =
        button.dataset.field ||
        (button.dataset.format ? "answerMode" : "direction");
      const field = form.elements[key];
      if (key === "count") {
        $("#custom-count").hidden = button.dataset.value !== "custom";
        if (!$("#custom-count").hidden) {
          field.focus();
          syncChoices();
          return;
        }
      }
      field.value =
        button.dataset.format ??
        button.dataset.value ??
        (field.value === "en-ja" ? "ja-en" : "en-ja");
      field.dispatchEvent(new Event("input", { bubbles: true }));
    });
    syncChoices();
    const read = () => {
      options = {
        ...options,
        ...Object.fromEntries(
          [
            "kind",
            "direction",
            "sentences",
            "words",
            "filter",
            "order",
            "count",
            "answerMode",
          ].map((k) => [k, form.elements[k].value]),
        ),
      };
      return selectItems(state, options);
    };
    const update = () => {
      try {
        $("#clear-range").hidden =
          !options.selectedIds &&
          !["sentences", "words"].some(
            (name) => form.elements[name].value,
          );
        const available = read();
        const n = available.length;
        const activeIds = activeSelection(options);
        const ids = activeIds && new Set(activeIds);
        const chosen = ids && state.items.filter((i) => ids.has(identity(i)));
        const schedule = form.elements.scheduleRange;
        const sourceKind = options.testKind || options.kind;
        const preset =
          schedule &&
          testPresets.find(
            (p) =>
              (p.kind || "sentence") === sourceKind &&
              !ids &&
              (sourceKind === "word" ? options.words : options.sentences) ===
                p.start + "-" + p.end,
          );
        if (schedule) schedule.value = preset?.id || "";
        const registered =
          preset &&
          state.items.filter(
            (i) =>
              i.kind === (preset.kind || "sentence") &&
              i.number >= preset.start &&
              i.number <= preset.end,
          ).length;
        const spans = [
          [labels.sentence, (options.kind !== "word" || options.testKind === "sentence") && options.sentences],
          [labels.word, (options.kind !== "sentence" || options.testKind === "word") && options.words],
        ].filter(([, value]) => value);
        $("#range-summary").textContent = preset
          ? `${preset.label}：${labels[preset.kind || "sentence"]}${preset.start}〜${preset.end}（予定${preset.end - preset.start + 1}問・登録済み${registered}問）。`
          : chosen
            ? `一覧から ${chosen.length} 問選択（${labels.sentence} ${chosen.filter((i) => i.kind === "sentence").length} / ${labels.word} ${chosen.filter((i) => i.kind === "word").length}）。`
            : spans.length
              ? spans.map(([label, range]) => label + " " + range).join(" · ")
              : "全範囲";
        if (options.testKind && options.kind !== options.testKind) {
          $("#range-summary").textContent += options.kind === "all"
            ? " 対応する例文と単語"
            : ` 範囲内の${labels[options.testKind]}に対応する${labels[options.kind]}`;
        }
        $("#target-count").textContent =
          `対象 ${n} 問${Number(options.count) && Number(options.count) < n ? ` · 出題 ${Number(options.count)}問` : ""}`;
        if (!n) {
          const linkedMode = options.testKind && options.kind !== "all" && options.kind !== options.testKind;
          $("#target-count").textContent += !state.items.length
            ? " · 教材を登録してください"
            : linkedMode && options.filter === "all"
              ? ` · 対応する${labels[options.kind]}がありません。範囲か種類を変更してください`
              : " · 条件を変更してください";
        }
        const missingChoices =
          options.answerMode === "choice" &&
          !canOfferChoices(
            available,
            state.items,
            options.direction,
            state.settings,
          );
        if (missingChoices)
          $("#target-count").textContent += " · 4択には別解や重複を除いて誤答候補が3件必要です";
        form.querySelector('[type="submit"]').disabled = !n || missingChoices;
        $("#range-feedback").textContent = $("#target-count").textContent;
        syncChoices();
        return true;
      } catch (e) {
        $("#range-feedback").textContent = e.message;
        $("#range-summary").textContent = "範囲を確認してください";
        $("#target-count").textContent = e.message;
        form.querySelector('[type="submit"]').disabled = true;
      }
    };
    const saveSetup = () => {
      const saved = {
        ...readTiming(form, state.settings),
        answerMode: options.answerMode,
        studyOptions: { ...options },
      };
      validateSettings(saved);
      pendingSetupSave = pendingSetupSave.then(() => commit((s) => {
        s.settings = saved;
      })).catch((error) => {
        notify(error.message);
        return false;
      });
      return pendingSetupSave;
    };
    form.addEventListener("input", (event) => {
      syncChoices();
      if (event.target.name === "scheduleRange") {
        options = applyTest(options, event.target.value);
        if (!geography) options.kind = form.elements.kind.value;
        for (const field of ["kind", "sentences", "words"])
          form.elements[field].value = options[field];
      }
      const field = event.target.name;
      if (["sentences", "words"].includes(field)) options.selectedIds = null;
      if (options.testKind && ["sentences", "words"].includes(field)) {
        const sourceField = options.testKind === "sentence" ? "sentences" : "words";
        if (sourceField !== field) form.elements[sourceField].value = "";
        options.testKind = null;
      }
      if (update()) {
        try { saveSetup(); } catch (e) { notify(e.message); }
      }
    });
    $("#choose-range").onclick = async () => {
      try {
        if (!update() || !(await saveSetup())) return;
        $("#range-sheet").close();
        rangeDraft = null;
        location.replace(href("pick-range"));
      } catch (e) {
        notify(e.message);
      }
    };
    $("#clear-range").onclick = async () => {
      options.testKind = null;
      options.selectedIds = null;
      for (const field of ["sentences", "words"])
        form.elements[field].value = "";
      try {
        if (update()) await saveSetup();
      } catch (e) {
        notify(e.message);
      }
    };
    update();
    if (preset || persistRange) saveSetup();
    bindResume();
    let starting = false;
    form.onsubmit = async (e) => {
      e.preventDefault();
      if (starting) return;
      starting = true;
      try {
        await pendingSetupSave;
        await startStudy(read(), {
          ...readTiming(form, state.settings),
          answerMode: options.answerMode,
        });
      } catch (e) {
        notify(e.message);
      } finally {
        starting = false;
      }
    };
  }
  // The cursor is saved in the same IndexedDB transaction as each grade.
  // Only the unfinished answer is stored separately, keyed to that cursor.
  const draftKey = "duo-answer:" + (geography ? "geography" : "english");
  let lastDraftWarning = false;
  function saveDraft() {
    if (!study) return;
    const { queue, config, lastTick, judgment, ...draft } = study;
    try {
      localStorage.setItem(
        draftKey,
        JSON.stringify({ ...draft, step: state.activeStudy?.step }),
      );
    } catch {
      if (!lastDraftWarning)
        notify(
          "回答の下書きを保存できませんでした。採点済みの進捗は端末に保存されています。",
        );
      lastDraftWarning = true;
    }
  }
  function restoreStudy() {
    const active = state.activeStudy;
    const session =
      active &&
      state.sessions.find((s) => s.id === active.sessionId && !s.ended);
    if (!session) return;
    const byId = new Map(state.items.map((i) => [identity(i), i]));
    const queue = active.ids.map((id) => byId.get(id));
    if (!queue[active.index] || queue.some((i) => !i)) return;
    let draft;
    try {
      draft = JSON.parse(localStorage.getItem(draftKey));
    } catch {
      /* Use the committed cursor. */
    }
    study = {
      phase: "question",
      elapsed: 0,
      activeSeconds: 0,
      hints: 0,
      answer: "",
      drawing: emptyDrawing(),
      inputMode: active.config.answerMode,
      retried: !!active.retried,
      ...(draft?.sessionId === session.id &&
      draft.step === active.step &&
      draft.index === active.index
        ? draft
        : {}),
      queue,
      config: active.config,
      index: active.index,
      sessionId: session.id,
      direction: session.direction,
      dailyDate: session.dailyDate,
      paused: true,
      lastTick: performance.now(),
    };
  }
  function checkpoint(session, queue, config) {
    return {
      sessionId: session.id,
      ids: queue.map(identity),
      config,
      index: 0,
      step: 0,
    };
  }
  async function startStudy(
    queue,
    config,
    runOptions = options,
    preserveSetup = false,
  ) {
    config = { ...config };
    delete config.studyOptions;
    validateSettings(config);
    if (
      config.answerMode === "choice" &&
      !canOfferChoices(queue, state.items, runOptions.direction, config)
    )
      throw Error(
        "4択には同じ種類で別解や重複を除いて誤答候補が3件必要です。問題を追加するか、別の回答方法を選んでください。",
      );
    if (runOptions.order === "random") queue = priorityOrder(queue, masteryIndex(state), identity);
    if (runOptions.count) queue = queue.slice(0, Number(runOptions.count));
    if (!queue.length)
      throw Error(
        "出題できる問題がありません。範囲・方法を選び直してください。",
      );
    const session = {
      id: crypto.randomUUID(),
      started: Date.now(),
      direction: runOptions.direction,
      attempts: [],
      practice: { options: runOptions, config },
      seconds: 0,
    };
    if (
      !(await commit((s) => {
        if (study)
          s.sessions.find((item) => item.id === study.sessionId).ended =
            Date.now();
        s.sessions.push(session);
        s.activeStudy = checkpoint(session, queue, config);
        if (!preserveSetup)
          s.settings = { ...config, studyOptions: { ...runOptions } };
      }))
    )
      return;
    study = {
      queue,
      index: 0,
      sessionId: session.id,
      direction: runOptions.direction,
      config,
      phase: "question",
      elapsed: 0,
      activeSeconds: 0,
      lastTick: performance.now(),
      paused: false,
      hints: 0,
      answer: "",
      inputMode: config.answerMode,
      drawing: emptyDrawing(),
      retried: false,
    };
    go("learn");
  }
  async function daily() {
    if (study) {
      app.innerHTML =
        title(dailyTitle) +
        `<section class="card"><p>途中の学習があります。記録して終了してから始められます。</p>${resumeLink()}<button id="finish-for-daily">学習を終了して${dailyTitle}へ</button></section>`;
      $("#finish-for-daily").onclick = async () => {
        await finish();
        if (!study) go("daily");
      };
      bindResume();
      return;
    }
    const queue = dailyWords(state, day(), geography ? "all" : "word");
    const dailyLabel = geography ? "問題" : "単語";
    if (!queue.length) {
      app.innerHTML =
        title(dailyTitle) +
        `<section class="card"><p>対象の${dailyLabel}がまだありません。キーボード回答で「覚えた」と評価した${dailyLabel}から出題します。</p><p>10件未満の場合は、対象の${dailyLabel}だけを出題します。</p>${link("setup", "学習設定へ")}${link("data", dailyLabel + "を登録する")}</section>`;
      return;
    }
    app.innerHTML = title(dailyTitle, "準備中…");
    const session = {
      id: crypto.randomUUID(),
      started: Date.now(),
      direction: geography ? "en-ja" : "ja-en",
      dailyDate: day(),
      attempts: [],
    };
    const config = { ...state.settings, answerMode: "text" };
    delete config.studyOptions;
    session.seconds = 0;
    session.practice = {
      options: {
        ...defaultOptions,
        kind: "all",
        direction: session.direction,
        selectedIds: queue.map(identity),
      },
      config,
    };
    if (
      !(await commit((s) => {
        s.sessions.push(session);
        s.activeStudy = checkpoint(session, queue, config);
      }))
    )
      return;
    // Do not change the saved regular study setup.
    study = {
      queue,
      index: 0,
      sessionId: session.id,
      dailyDate: day(),
      direction: geography ? "en-ja" : "ja-en",
      config,
      phase: "question",
      elapsed: 0,
      activeSeconds: 0,
      lastTick: performance.now(),
      paused: false,
      hints: 0,
      answer: "",
      inputMode: "text",
      drawing: emptyDrawing(),
      retried: false,
    };
    go("learn");
  }
  function studyHeader(name) {
    return `<div class="study-header"><a class="detail-back" href="#hub/home" aria-label="中断してホームへ">‹ 戻る</a><h1>${name}</h1><div class="study-tools">${favoriteStar(current())}<button id="pause">${study.paused ? "再開" : "一時停止"}</button></div></div><p class="study-position" style="--completed:${(100 * study.index) / study.queue.length}%">${study.index + 1} / ${study.queue.length} 問 · 残り ${study.queue.length - study.index - 1} 問 · ${type(current())} ${current().number} · ${levelLabel(masteryIndex(state).get(identity(current())))}</p>`;
  }
  function favoriteStar(item, label = "お気に入り") {
    return `<button type="button" class="favorite-star" data-favorite-id="${esc(identity(item))}" aria-label="${esc(label)}"></button>`;
  }
  async function toggleFavorite(id) {
    return commit((s) => {
      const target = s.items.find((i) => identity(i) === id);
      if (target) target.favorite = !target.favorite;
    });
  }
  function bindFavorites() {
    const buttons = app.querySelectorAll("[data-favorite-id]");
    const refresh = () => {
      const favorites = new Set(state.items.filter(i => i.favorite).map(identity));
      for (const button of buttons) {
        const selected = favorites.has(button.dataset.favoriteId);
        button.setAttribute("aria-pressed", String(selected));
        button.textContent = selected ? "★" : "☆";
      }
    };
    refresh();
    for (const button of buttons) {
      button.onclick = async () => {
        if (await toggleFavorite(button.dataset.favoriteId)) refresh();
      };
    }
  }
  function detailFields(item) {
    return [
      ["別解（英語）", (item.aliasesEn || []).join(" / ")],
      [geography ? "別解" : "別解（日本語）", (item.aliasesJa || []).join(" / ")],
      ["品詞", item.partOfSpeech],
      ["語義", item.duoMeanings],
      ["語源・語の成り立ち", item.etymology],
      ["その他の意味", item.otherMeanings],
      ["説明", item.notes],
      ["類義語", item.synonyms],

      [
        "関連語（出題対象外）",
        (item.relatedWords || []).map((r) => `${r.en}：${r.ja}`).join("\n"),
      ],
      ["関連表現", (item.related || []).join("\n")],
    ]
      .filter(([, v]) => v)
      .map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`)
      .join("");
  }
  function wordReview() {
    const item = current();
    if (item.kind !== "word") return "";
    const fields = detailFields(item);
    return `${exampleHTML()}<section class="word-review" aria-label="${type(item)}の詳細">
      <div class="word-heading"><small>${type(item)} ${item.number}</small>
        <strong>${esc(item.en)}</strong><span>${esc(item.ja)}</span>
      </div>
      ${fields ? `<dl>${fields}</dl>` : ""}
    </section>`;
  }
  function exampleHTML(item = current()) {
    if (geography || item.kind !== "word") return "";
    const example = wordExample(item, state.items);
    if (!example) return "";
    const english = example.parts.map(({ text, highlight }) =>
      highlight ? `<mark>${esc(text)}</mark>` : esc(text)
    ).join("");
    return `<aside class="word-example" aria-label="例文"><small>例文 ${example.number}</small><div lang="en">${english}</div><div lang="ja">${esc(example.ja)}</div></aside>`;
  }
  function learnCard() {
    const item = current(),
      revealed = study.phase !== "question",
      disabled = study.paused || busy;
    const parts =
      !geography && study.direction === "en-ja" && item.kind === "sentence"
        ? cardWordSegments(item, state.items)
        : [{ text: study.direction === "en-ja" ? item.en : item.ja }];
    const ratingButtons = `<div class="row card-ratings"><button data-card-rating="0" ${disabled ? "disabled" : ""}>覚えていない</button><button data-card-rating="1" ${disabled ? "disabled" : ""}>微妙</button><button class="primary" data-card-rating="2" ${disabled ? "disabled" : ""}>覚えた</button></div>`;
    app.innerHTML = `<div class="learning card-learning">${studyHeader("カード学習")}<div class="card-clock"><span id="timer"></span><progress id="card-timer" aria-label="残り時間" max="${study.config.limit}" value="${Math.max(0, study.config.limit - study.elapsed)}" ${study.config.timer ? "" : "hidden"}></progress></div><p id="paused" ${study.paused ? "" : "hidden"}>一時停止中です。</p><section class="swipe-card learning-card" aria-label="学習カード"><div class="card-question"><p class="prompt">${parts.map((part, i) => (part.translation ? `<button type="button" class="card-word" data-card-word="${i}" ${disabled ? "disabled" : ""}>${esc(part.text)}</button>` : esc(part.text))).join("")}</p><p id="card-word-meaning" role="status"></p></div>
        <div class="card-answer" aria-live="polite" ${revealed ? "" : "hidden"}><p>${revealed ? esc(answerText()) : ""}</p>${revealed ? wordReview() : ""}</div></section><reading-pages hidden></reading-pages><p id="hint" hidden></p>${revealed ? ratingButtons : `<button id="flip-card" class="primary" ${disabled ? "disabled" : ""}>カードをめくる</button>`}<div class="row"><button id="skip" class="quiet-action" ${disabled ? "disabled" : ""}>スキップ</button><button id="finish" class="quiet-action">ここで終了して結果を見る</button></div></div>`;
    bindFavorites();
    $("#pause").onclick = () => {
      if (!study.paused) advanceClock();
      study.paused = !study.paused;
      study.lastTick = performance.now();
      learn();
    };
    $("#finish").onclick = finish;
    $("#skip").onclick = async () => {
      if (await recordAttempt(null, "skip")) next();
    };
    if (!revealed) {
      const reveal = () => {
        if (study.paused || busy || study.phase !== "question") return;
        study.phase = "evaluate";
        $(".card-answer").insertAdjacentHTML("beforeend", wordReview());
        showCardAnswer($(".swipe-card"), answerText());
        const flip = $("#flip-card");
        const focusRating = document.activeElement === flip;
        flip.outerHTML = ratingButtons;
        bindRatings();
        if (focusRating) $('[data-card-rating="2"]').focus({ preventScroll: true });
        updateClockUI();
        saveDraft();
      };
      revealCurrentCard = reveal;
      $("#flip-card").onclick = reveal;
      if (!disabled) bindCardTap($(".swipe-card"), reveal);
    }
    app.querySelectorAll("[data-card-word]").forEach(
      (button) =>
        (button.onclick = () => {
          if (study.paused || busy) return;
          $("#card-word-meaning").textContent =
            parts[Number(button.dataset.cardWord)].translation;
          if (study.phase === "question") study.wordHints = (study.wordHints || 0) + 1;
        }),
    );
    const rate = async (rating) => {
      if (study.paused || busy || study.phase !== "evaluate") return false;
      app
        .querySelectorAll("[data-card-rating]")
        .forEach((button) => (button.disabled = true));
      if (await recordAttempt(rating, "unknown")) {
        next();
        return true;
      }
      learn();
      return false;
    };
    function bindRatings() {
      for (const button of app.querySelectorAll("[data-card-rating]"))
        button.onclick = () => rate(Number(button.dataset.cardRating));
    }
    bindRatings();
    activeNavigation = {
      previous: () => {
        if (study.phase !== "evaluate" || study.paused || busy) return false;
        void rate(2);
        return true;
      },
      next: () => {
        if (study.phase !== "evaluate" || study.paused || busy) return false;
        void rate(0);
        return true;
      },
    };
    const card = $(".swipe-card");
    bindCardSwipe(card, () => study.phase === "evaluate" && !study.paused && !busy, rate);
    updateClockUI();
  }
  function timingFields(s) {
    return `<div class="row"><label><input type="checkbox" name="timer" ${s.timer ? "checked" : ""}>時間制限を使う</label><label><input type="checkbox" name="hints" ${s.hints ? "checked" : ""}>ヒントを使う</label></div><div class="grid"><label>制限時間（秒）<input name="limit" type="number" min="1" max="3600" value="${s.limit}" required></label><label>ヒント開始（秒）<input name="hintStart" type="number" min="0" max="3600" value="${s.hintStart}" required></label><label>ヒント間隔（秒）<input name="hintInterval" type="number" min="1" max="300" value="${s.hintInterval}" required></label></div>`;
  }
  function readTiming(form, s) {
    return {
      ...s,
      ...Object.fromEntries(
        ["limit", "hintStart", "hintInterval"].map((k) => [
          k,
          Number(form.elements[k].value),
        ]),
      ),
      timer: form.elements.timer.checked,
      hints: form.elements.hints.checked,
    };
  }
  function current() {
    return study.queue[study.index];
  }
  function answerText() {
    const item = current();
    return study.direction === "en-ja" ? item.ja : item.en;
  }
  function typedAnswerHTML(disabled) {
    if (study.inputMode === "scribble")
      return `<textarea id="answer" aria-label="あなたの回答" placeholder="ここに書いてください" lang="${answerLanguage(study.direction)}" autocomplete="off" autocorrect="off" spellcheck="false" ${disabled}>${esc(study.answer)}</textarea>`;
    const parts = !study.freeText && answerScaffold(answerText());
    if (
      study.inputMode === "text" &&
      answerLanguage(study.direction) === "en" &&
      /[a-z0-9]/i.test(answerText())
    )
      return spellingHTML(study.answer, disabled, esc, answerText());
    if (!parts)
      return `<label>あなたの回答<textarea id="answer" lang="${answerLanguage(study.direction)}" autocomplete="off" ${disabled}>${esc(study.answer)}</textarea></label>`;
    const values = study.symbolValues || [];
    return `<fieldset class="symbol-answer"><legend>あなたの回答（記号は入力済み）</legend><div class="symbol-slots">${parts.map((p) => (p.slot === undefined ? `<span class="answer-symbol">${esc(p.text)}</span>` : `<textarea ${p.slot === 0 ? 'id="answer"' : ""} data-answer-slot="${p.slot}" aria-label="${p.slot === 0 ? "あなたの回答" : `続きの回答 ${p.slot + 1}`}" lang="${answerLanguage(study.direction)}" rows="2" ${disabled}>${esc(values[p.slot] || "")}</textarea>`)).join("")}</div><button type="button" id="free-text" class="quiet-action" ${disabled}>記号も含めて全文入力する</button></fieldset>`;
  }
  function choiceGrid(reveal) {
    return `<div class="choice-grid" role="group" aria-label="正しい答えを選択">${study.choices
      .map((v, i) => {
        const correct = v === answerText(),
          selected = v === study.answer;
        const mark = reveal
          ? correct
            ? "✓ 正解"
            : selected
              ? "× 選択"
              : ""
          : "";
        // Restored sessions from older versions only stored the visible answers.
        const [answer, prompt] = study.direction === "en-ja" ? ["ja", "en"] : ["en", "ja"];
        const pair = reveal && (study.choicePrompts?.[i] ??
          (correct ? current() : state.items.find(x => x.kind === current().kind && x[answer] === v))?.[prompt]);
        return `<button type="button" data-choice="${i}" ${reveal || study.paused ? "disabled" : ""} class="${reveal && correct ? "choice-correct" : reveal && selected ? "choice-picked" : ""}">
          <span aria-hidden="true" class="choice-index">${i+1}</span>
          <span class="choice-text">${esc(v)}${mark ? `<small>${mark}</small>` : ""}</span>
          ${pair ? `<span class="choice-pair">${esc(pair)}</span>` : ""}
        </button>`;
      })
      .join("")}</div>`;
  }
  function answerFormHTML() {
    const disabled = study.paused ? "disabled" : "";
    const handwriting = study.inputMode === "handwriting";
    if (study.inputMode === "choice") {
      if (!study.choices) {
        const choices = choiceItems(current(), state.items, study.direction, study.config);
        const englishPrompt = study.direction === "en-ja";
        study.choices = choices.map(x => englishPrompt ? x.ja : x.en);
        study.choicePrompts = choices.map(x => englishPrompt ? x.en : x.ja);
      }
      return `<form id="answer-form">${choiceGrid(false)}<button type="button" id="unknown-choice" ${disabled}>わからない</button><button type="button" id="skip" class="quiet-action" ${disabled}>スキップ</button></form>`;
    }
    if (study.inputMode === "card")
      return `<form id="answer-form"><p class="muted">答えを思い出してからカードをめくりましょう。</p><button class="primary" ${disabled}>カードをめくる</button><button type="button" id="skip" class="quiet-action" ${disabled}>スキップ</button></form>`;
    return `<form id="answer-form">
    <label class="input-method">入力方法
      <select id="input-method" ${disabled}>
        <option value="text" ${study.inputMode === "text" ? "selected" : ""}>キーボード</option>
        <option value="scribble" ${study.inputMode === "scribble" ? "selected" : ""}>スクリブル</option>
        <option value="handwriting" ${handwriting ? "selected" : ""}>手書きノート</option>
      </select>
    </label>
    ${
      handwriting
        ? notebook(disabled)
        : `${study.inputMode === "scribble" ? '<p class="scribble-help">iPadのスクリブルで文字に変換して自動採点します。筆跡のまま残すには「手書きノート」を選んでください。</p>' : ""}${typedAnswerHTML(disabled)}`
    }
    <div class="row"><button class="primary" ${disabled}>回答を確認</button><button type="button" id="skip" class="quiet-action" ${disabled}>スキップ</button></div>
  </form>`;
  }
  function bindHandwriting() {
    handwritingEditor = bindNotebook($("#answer-form"), {
      drawing: study.drawing,
      disabled: study.paused,
      onCommit(drawing) {
        study.drawing = drawing;
        saveDraft();
      },
      onLimit: () =>
        notify(
          "この回答欄の筆跡がいっぱいです。不要な線を消すか、キーボードに切り替えてください。",
        ),
    });
    canvasControllers.push(handwritingEditor);
  }
  let boardView;
  function finishBoard() {
    lastResult = study.sessionId;
    study = null;
    boardView = null;
    if (isActive() && onLearn()) go("result");
  }
  async function gradeSlot(item, answer, correctness, hints) {
    const run = study;
    const index = run.queue.findIndex((entry, i) =>
      i >= run.index && identity(entry) === identity(item));
    if (index < 0) return false;
    const saved = await recordAttempt(correctness === "correct" ? 2 : 0, correctness,
      false, { index, answer, hints });
    if (!saved || study !== run) return false;
    advanceSlot(run.queue, run.index, index);
    run.index++;
    run.retried = false;
    run.activeSeconds = 0;
    run.lastTick = performance.now();
    if (run.index === run.queue.length && !onLearn()) {
      finishBoard();
      return false;
    }
    return true;
  }
  function pauseBoard() {
    if (busy) return;
    if (!study.paused) advanceClock();
    if (!study) return;
    study.paused = !study.paused;
    study.lastTick = performance.now();
    learn();
  }
  multiChoiceLayout.addEventListener("change", () => {
    if (!busy && study?.inputMode === "choice" && isActive() && onLearn()) learn();
  });
  function learn() {
    boardView = null;
    revealCurrentCard = null;
    activeNavigation = null;
    disposeCanvases();
    if (!study) {
      app.innerHTML =
        title("学習を選んでください") + link("setup", "学習設定へ", true);
      return;
    }
    const canShowBoard = study.inputMode === "choice" && study.queue.length >= 6 &&
      study.phase === "question" && multiChoiceLayout.matches;
    if (!canShowBoard && study.index === study.queue.length) return finishBoard();
    if (canShowBoard && !study.singleChoice) {
      if (study.parkedBoard) {
        study.board = study.parkedBoard;
        delete study.parkedBoard;
        const slot = study.board.slots.find(s => s?.id === identity(current()));
        if (slot) Object.assign(slot, { elapsed: study.elapsed, hints: study.hints });
      }
      boardView = mountChoiceBoard(app, study, state.items, {
        esc, type, star: favoriteStar, example: exampleHTML, fields: detailFields, bindStars: bindFavorites,
        grade: gradeSlot, save: saveDraft, pause: pauseBoard, complete: finishBoard, finish,
        single: () => {
          if (busy || !current()) return;
          study.singleChoice = true;
          learn();
        },
      });
      return;
    }
    if (study.board) {
      const first = study.board.slots.find(s => s?.id === identity(current()));
      study.elapsed = first?.elapsed || 0;
      study.hints = first?.hints || 0;
      // Split view and rotation can briefly shrink the viewport. Keep the board
      // until a single-question grade actually advances the session.
      study.parkedBoard = study.board;
      study.choices = null;
      delete study.board;
    }
    saveDraft();
    if (study.inputMode === "card") {
      learnCard();
      return;
    }
    const item = current(),
      prompt = study.direction === "en-ja" ? item.en : item.ja;
    const pen = ["handwriting", "scribble"].includes(study.inputMode);
    const question = study.phase === "question";
    const layout = pen ? " pen-study " + study.inputMode : study.inputMode === "text" ? " keyboard-study" : "";
    app.innerHTML = `<div class="learning${layout}">
      ${studyHeader(study.dailyDate ? dailyTitle : pen ? "手書き学習" : "学習")}
      <span id="timer" aria-live="off"></span>
      <p id="paused" ${study.paused ? "" : "hidden"}>一時停止中です。タイマーは進みません。${pen && study.paused ? '<button type="button" class="primary" id="resume-pen">学習を再開</button>' : ""}</p>
      <section class="${pen ? "pen-sheet" : "card learning-card"}">
        <p class="prompt">${esc(prompt)}</p><p class="hint" id="hint"></p>
        ${question ? answerFormHTML() : evaluation()}
      </section>
      ${pen ? "" : "<reading-pages hidden></reading-pages>"}
      ${study.retried ? '<p class="muted">再挑戦中です。前の回答の記録は残ります。</p>' : ""}
      <button id="finish" class="quiet-action" aria-label="ここで終了して結果を見る">${pen ? "終了" : "ここで終了して結果を見る"}</button>
    </div>`;
    if (pen) {
      // Keep Safari's long-press selection out of both writing surfaces.
      // Bind to this screen only, without interfering with taps or scroll.
      $(".pen-study").addEventListener("selectstart", (event) => {
        const target = event.target instanceof Element ? event.target : event.target.parentElement;
        if (!target?.closest("input, textarea, select")) event.preventDefault();
      });
      $(".study-position").append($("#timer"));
      if (question) {
        $(".pen-sheet").prepend($(".input-method"));
        if (study.config.hints) $("#hint").classList.add("reserve-hint");
        $("#input-method").setAttribute("aria-label", "入力方法");
      }
    }
    if (canShowBoard) {
      const multi = document.createElement("button");
      multi.textContent = "6問表示";
      multi.onclick = () => {
        if (busy) return;
        study.singleChoice = false;
        learn();
      };
      $(".study-tools").prepend(multi);
    }
    const bottom = document.createElement("div");
    bottom.className = "answer-controls";
    $("#finish").before(bottom);
    if (pen) bottom.append($("#finish"));
    if ($(".pen-actions")) bottom.append($(".pen-actions"));
    const submitButton = $("#answer-form .primary:not([type=button])");
    if (submitButton) {
      submitButton.setAttribute("form", "answer-form");
      bottom.append(submitButton);
    }
    if ($("#auto-next")) {
      bottom.append($("#auto-next"));
      if (study.inputMode === "text" || study.inputMode === "scribble") {
        const retry = document.createElement("button");
        retry.id = "retry-now";
        retry.type = "button";
        retry.textContent = "解き直す";
        retry.disabled = study.paused;
        bottom.append(retry);
      }
    }
    if ($("#unknown-choice")) bottom.append($("#unknown-choice"));
    if ($("#skip")) bottom.append($("#skip"));
    bindFavorites();
    const resumeHere = () => {
      if (!study?.paused || !onLearn()) return;
      study.paused = false;
      study.lastTick = performance.now();
      learn();
    };
    if ($("#resume-pen")) $("#resume-pen").onclick = resumeHere;
    $("#pause").onclick = () => {
      if (study.paused) return resumeHere();
      captureAnswer();
      advanceClock();
      study.paused = true;
      study.lastTick = performance.now();
      learn();
    };
    $("#finish").onclick = finish;
    if (study.phase === "question") {
      const method = $("#input-method");
      if (method)
        method.onchange = async () => {
          if (study.paused || busy) return;
          captureAnswer();
          const mode = method.value;
          const changed = await commit((s) => {
            s.settings.answerMode = mode;
            s.activeStudy.config.answerMode = mode;
          });
          if (changed) {
            if (study.inputMode === "scribble" && study.answer) study.freeText = true;
            study.inputMode = mode;
            options.answerMode = mode;
          }
          learn();
        };
      const input = $("#answer");
      if ($("#free-text"))
        $("#free-text").onclick = () => {
          captureAnswer();
          study.freeText = true;
          learn();
        };
      for (const input of app.querySelectorAll(
        "#answer, [data-answer-slot]:not(#answer)",
      )) {
        let composing = false,
          compositionEnded = -Infinity;
        input.addEventListener("compositionstart", () => (composing = true));
        input.addEventListener("compositionend", () => {
          composing = false;
          compositionEnded = performance.now();
        });
        input.oninput = () => {
          captureAnswer();
          saveDraft();
        };
        input.onkeydown = (e) => {
          if (
            e.key === "Enter" &&
            !e.repeat &&
            !e.shiftKey &&
            !e.isComposing &&
            !composing &&
            e.keyCode !== 229 &&
            performance.now() - compositionEnded > 80
          ) {
            e.preventDefault();
            if (!study.paused) {
              const inputs = [
                ...app.querySelectorAll(
                  "#answer, [data-answer-slot]:not(#answer)",
                ),
              ];
              const nextInput = inputs[inputs.indexOf(input) + 1];
              if (nextInput) nextInput.focus();
              else submit();
            }
          }
        };
      }
      if ($(".spelling")) bindSpelling($(".spelling"), answerText());
      if (input && !study.paused && matchMedia("(pointer: fine)").matches)
        input.focus({ preventScroll: true });
      if (study.inputMode === "handwriting") bindHandwriting();
      app.querySelectorAll("[data-choice]").forEach(
        (button) =>
          (button.onclick = () => {
            study.answer = study.choices[Number(button.dataset.choice)];
            submit();
          }),
      );
      if ($("#unknown-choice")) $("#unknown-choice").onclick = () => {
        study.answer = "";
        submit();
      };
      $("#answer-form").onsubmit = (e) => {
        e.preventDefault();
        submit();
      };
      $("#skip").onclick = async () => {
        if (await recordAttempt(null, "skip")) next();
      };
    } else {
      mountDrawingPreviews();
      app.querySelectorAll("[data-rating]").forEach(
        (b) =>
          (b.onclick = async () => {
            const correctness = $("#correctness").value;
            if (await recordAttempt(Number(b.dataset.rating), correctness))
              next();
          }),
      );
      const recordAndContinue = async (rating, retry, correctness = $("#correctness").value) => {
        if (await recordAttempt(rating, correctness, retry)) {
          if (retry) resetQuestion(true);
          else next();
        }
      };
      if ($("#auto-next")) {
        const suggestedRating = Number($("#auto-next").dataset.suggestedRating);
        const previous = level(masteryIndex(state).get(identity(item)));
        const updateLevel = () => {
          const gained = $("#correctness").value === "correct" && previous < maxLevel;
          $("#auto-next").textContent = gained
            ? `Lv.${previous + 1} に上げて次へ`
            : "記録して次へ";
        };
        $("#correctness").onchange = updateLevel;
        updateLevel();
        $("#auto-next").onclick = () => recordAndContinue(suggestedRating, false);
        if ($("#retry-now"))
          $("#retry-now").onclick = () => recordAndContinue(suggestedRating, true);
      }
      if (pen) {
        canvasControllers.push(bindPractice($(".pen-sheet"), study.drawing, study.paused, () =>
          notify("練習欄がいっぱいです。不要な線を消してから続けてください。"),
        ));
      }
      if (study.inputMode === "handwriting") {
        bindInkReview(app, study, item, state.items, async (grade, reading) => {
          if (await recordAttempt(grade === "correct" ? 2 : 0, grade, false, null, reading)) next();
        });
      }
      for (const button of app.querySelectorAll("[data-pen-grade]")) {
        button.onclick = () => {
          const grade = button.dataset.penGrade;
          const retry = grade === "retry";
          const result = retry ? (study.timedOut ? "timeout" : "incorrect") : grade;
          return recordAndContinue(result === "correct" ? 2 : 0, retry, result);
        };
      }
      $("#retry").onclick = () => recordAndContinue(0, true);
    }
    updateClockUI();
  }
  function submit() {
    if (study.paused || busy) return;
    captureAnswer();
    advanceClock();
    if (study.phase !== "question") return;
    study.phase = "evaluate";
    study.judgment = answerJudgment();
    learn();
    $("#auto-next")?.focus({ preventScroll: true });
  }
  function answerJudgment() {
    if (study.inputMode !== "handwriting") {
      const result = judge(
        study.answer,
        current(),
        study.direction,
        study.config,
      );
      if (geography && result.exact) result.status = "correct";
      return result;
    }
    const item = current();
    return {
      status: "self",
      exact: false,
      answers:
        study.direction === "en-ja"
          ? [item.ja, ...item.aliasesJa]
          : [item.en, ...item.aliasesEn],
    };
  }
  function diffHTML(input, expected) {
    const parts = difference(input, expected);
    const render = (p, tag) =>
      `${esc(p.prefix)}<${tag}>${esc(p.changed) || "（文字なし）"}</${tag}>${esc(p.suffix)}`;
    return `<div class="scroll"><p class="muted">異なる範囲を強調しています（表記上の比較）。</p><table><tr><th>比較</th><th>回答</th></tr><tr><td>入力</td><td>${render(parts.answer, "del")}</td></tr><tr><td>登録された答え</td><td>${render(parts.expected, "ins")}</td></tr></table></div>`;
  }
  function evaluation() {
    const result = study.judgment || answerJudgment();
    const handwritten = study.inputMode === "handwriting";
    const manual = handwritten || study.inputMode === "card";
    const score =
      study.inputMode === "choice"
        ? Number(result.exact)
        : matchScore(study.answer, result.answers, study.config);
    const autoRating = study.timedOut ? 0 : memoryRating(score);
    const status = study.timedOut
      ? "時間切れ"
      : handwritten
        ? "手書きの回答を見比べましょう"
        : result.status === "correct"
          ? "登録された正解と一致しました"
          : result.status === "spelling"
            ? "スペルミスの可能性"
            : "意味の一致は自動判断できません。自己判定してください";
    const grading = `<label>回答の正誤（自己判定で変更できます）<select id="correctness"><option value="correct" ${result.exact && !study.timedOut ? "selected" : ""}>正解</option><option value="incorrect" ${!manual && !result.exact && !study.timedOut ? "selected" : ""}>不正解</option><option value="unknown" ${manual && !result.exact && !study.timedOut ? "selected" : ""}>判断保留</option>${study.timedOut ? '<option value="timeout" selected>時間切れ</option>' : ""}</select></label><p>今回の手応えを選んで次へ</p><div class="row">${ratings.map((r, i) => `<button data-rating="${i}" ${study.paused ? "disabled" : ""}>${r}</button>`).join("")}</div><p><button id="retry" ${study.paused ? "disabled" : ""}>覚えてないとして記録し、その場で再挑戦</button></p>`;
    const suggested = `<button id="auto-next" data-suggested-rating="${autoRating}" class="primary" ${study.paused ? "disabled" : ""}>記録して次へ</button>`;
    if (study.inputMode === "choice") {
      const verdict = study.timedOut ? "時間切れ" : result.exact ? "正解！" : study.answer ? "不正解" : "答えを確認";
      return `<p class="choice-verdict" role="status">${verdict}</p>${choiceGrid(true)}
        ${wordReview()}${suggested}
        <details class="study-disclosure"><summary>自己採点・再挑戦</summary>${grading}</details>`;
    }
    if (handwritten) {
      const disabled = study.paused ? "disabled" : "";
      return `<div class="pen-review">
        <h2>${status}</h2>
        ${!study.timedOut && hasInk(study.drawing) ? inkResultHTML() : ""}
        ${practiceHTML(
          result.answers.map(esc),
          study.paused,
          `<h3>あなたの回答</h3>${drawingHTML(study.drawing, "あなたの手書き回答", "handwriting-review")}`,
        )}
        ${wordReview()}${geography ? "" : answerVocabulary()}
        <details class="study-disclosure"><summary>正誤と手応えを別々に記録する</summary>${grading}</details>
        <div class="pen-actions">
          <button data-pen-grade="retry" aria-label="書き直す" aria-describedby="retry-note" ${disabled}>書き直す<small id="retry-note">${study.timedOut ? "時間切れ" : "不正解"}で記録</small></button>
          <button id="ink-change" hidden>判定を変更</button>
          <button id="ink-next" class="primary" hidden>次へ</button>
          <button data-pen-grade="incorrect" ${disabled}>不正解</button>
          <button class="primary" data-pen-grade="correct" ${disabled}>正解</button>
        </div>
      </div>`;
    }
    const feedback =
      !manual && !result.exact && study.answer.trim()
        ? spellingFeedback(study.answer, result.answers, study.config, esc)
        : null;
    const submitted = `<div><h3>あなたの回答</h3><pre>${feedback?.input ?? esc(study.answer || "（未回答）")}</pre></div>`;
    const answers = feedback?.answers ?? result.answers.map(esc);
    return `<h2>${study.timedOut ? "時間切れ" : manual ? "正解と見比べましょう" : `一致率 ${Math.round(score * 100)}% · ${result.exact ? "正解" : "答えを確認"}`}</h2>
      ${manual ? "" : `<p>${status}</p>`}
      ${study.inputMode === "scribble"
        ? practiceHTML(answers, study.paused, `<div class="answer-comparison">${submitted}</div>`)
        : `<div class="answer-comparison">${submitted}<div><h3>正解候補</h3><pre>${answers.join("\n")}</pre></div></div>`}
      ${wordReview()}
      ${!manual && !geography ? answerVocabulary() : ""}
      ${manual ? grading : `${suggested}<details class="study-disclosure"><summary>自己採点・再挑戦</summary>${grading}</details>`}
      ${manual ? "" : `<details class="study-disclosure"><summary>判定の詳細</summary><p>正解を記録するたびに習得度が1段階上がります。表記の一致率は復習間隔の目安です。</p>${feedback || result.exact ? "" : diffHTML(study.answer, answerText())}</details>`}`;
  }
  async function recordAttempt(rating, correctness, retry = false, slot = null, reading = "") {
    if (study.paused || busy) return false;
    captureAnswer();
    const item = slot ? study.queue[slot.index] : current(),
      at = Date.now();
    return commit((s) => {
      const session = s.sessions.find((x) => x.id === study.sessionId);
      const attempt = {
        kind: item.kind,
        number: item.number,
        section: item.section,
        prompt: study.direction === "en-ja" ? item.en : item.ja,
        correctAnswer: study.direction === "en-ja" ? item.ja : item.en,
        answer: study.inputMode === "handwriting" ? reading : (slot?.answer ?? study.answer),
        inputMode: study.inputMode,
        ...(study.inputMode === "handwriting"
          ? { drawing: structuredClone(study.drawing) }
          : {}),
        correctness,
        rating: rating ?? 0,
        hints: slot?.hints ?? (study.hints + (study.wordHints || 0)),
        hintUnit: "word",
        at,
        retry: study.retried,
        direction: study.direction,
      };
      session.attempts.push(attempt);
      session.seconds = (session.seconds || 0) + activeItemSeconds();
      // Persist the picked question and cursor together, so a reload never
      // loses a different, still-visible question when answering out of order.
      if (slot) advanceSlot(s.activeStudy.ids, s.activeStudy.index, slot.index);
      s.activeStudy.step++;
      s.activeStudy.retried = retry;
      if (!retry) s.activeStudy.index++;
      if (s.activeStudy.index >= study.queue.length) {
        session.ended = at;
        delete s.activeStudy;
      }
      const k = key(item, study.direction);
      const record = nextRecord(
        s.records[k],
        rating ?? 0,
        study.config.intervals,
        at,
      );
      if (["incorrect", "timeout", "skip"].includes(correctness))
        record.mistakes++;
      s.records[k] = record;
    });
  }
  function next() {
    if (study.index + 1 >= study.queue.length) {
      lastResult = study.sessionId;
      study = null;
      go("result");
      return;
    }
    study.index++;
    resetQuestion(false);
  }
  function resetQuestion(retried) {
    delete study.parkedBoard;
    Object.assign(study, {
      phase: "question",
      choices: null,
      choicePrompts: null,
      elapsed: 0,
      activeSeconds: 0,
      lastTick: performance.now(),
      hints: 0,
      answer: "",
      symbolValues: [],
      freeText: false,
      wordHints: 0,
      drawing: emptyDrawing(),
      retried,
      paused: false,
      timedOut: false,
      judgment: null,
    });
    learn();
  }
  async function finish() {
    if (busy) return;
    if (study.index === study.queue.length) return finishBoard();
    const id = study.sessionId;
    if (
      !(await commit((s) => {
        const session = s.sessions.find((x) => x.id === id);
        session.ended = Date.now();
        session.seconds = (session.seconds || 0) + activeItemSeconds();
        delete s.activeStudy;
      }))
    )
      return;
    lastResult = id;
    study = null;
    go("result");
  }
  function activeItemSeconds() {
    return (
      study.activeSeconds +
      (study.paused
        ? 0
        : Math.max(0, performance.now() - study.lastTick) / 1000)
    );
  }
  function advanceClock() {
    if (!study) return;
    const now = performance.now();
    if (study.board) {
      const delta = study.paused ? 0 : (now - study.lastTick) / 1000;
      study.activeSeconds += delta;
      study.lastTick = now;
      if (isActive() && onLearn()) boardView?.tick(delta);
      return;
    }
    if (!study.paused) {
      const delta = Math.max(0, now - study.lastTick) / 1000;
      study.activeSeconds += delta;
      if (study.phase === "question") study.elapsed += delta;
    }
    study.lastTick = now;
    const s = study;
    if (!s.paused && s.phase === "question") {
      if (s.config.hints && s.elapsed >= s.config.hintStart)
        s.hints = Math.min(
          hintWords(answerText(), answerLanguage(s.direction)).length,
          1 +
            Math.floor(
              (s.elapsed - s.config.hintStart) / s.config.hintInterval,
            ),
        );
      if (s.config.timer && s.elapsed >= s.config.limit) {
        captureAnswer();
        s.elapsed = s.config.limit;
        if (s.inputMode === "card" && revealCurrentCard && isActive() && onLearn() && !busy) {
          revealCurrentCard();
          return;
        }
        s.timedOut = s.inputMode !== "card";
        s.phase = "evaluate";
        s.judgment = s.inputMode === "card" ? null : answerJudgment();
        if (isActive() && onLearn()) learn();
      }
    }
  }
  function updateClockUI() {
    if (!study || !$("#timer")) return;
    const timerText = study.config.timer
      ? `残り ${Math.max(0, Math.ceil(study.config.limit - study.elapsed))} 秒`
      : "時間制限なし";
    if ($("#timer").textContent !== timerText) $("#timer").textContent = timerText;
    if ($("#card-timer"))
      $("#card-timer").value =
        study.phase === "question"
          ? Math.max(0, study.config.limit - study.elapsed)
          : 0;
    if ($("#hint")) {
      const hint = study.hints
        ? `ヒント: ${hintWords(answerText(), answerLanguage(study.direction))
            .slice(0, study.hints)
            .join(" ")}`
        : "";
      if ($("#hint").textContent !== hint) $("#hint").textContent = hint;
    }
  }
  function pauseForLeaving() {
    if (study && !onLearn() && study.index === study.queue.length) return finishBoard();
    if (study && !study.paused) {
      captureAnswer();
      advanceClock();
      if (!study) return;
      study.paused = true;
      saveDraft();
      if (isActive() && onLearn()) learn();
    }
  }
  function result(requestedId) {
    const session =
      state.sessions.find((s) => s.id === (requestedId || lastResult)) ||
      (!requestedId && state.sessions.at(-1));
    if (!session) {
      app.innerHTML =
        title("学習結果") +
        "<p>履歴がありません。</p>" +
        link("home", "ホームへ");
      return;
    }
    const attempts = session.attempts;
    const wrong = attempts.filter((a) =>
      ["incorrect", "timeout", "skip"].includes(outcome(a)),
    );
    const graded = attempts.filter((a) => outcome(a) !== "unknown");
    const latest = new Map(attempts.map((a) => [identity(a), a]));
    const weak = [...latest]
      .filter(([, a]) => a.rating < 2)
      .map(([id]) => id);
    const missed = new Set(wrong.map(identity));
    const counts = levelCounts([...latest.values()], masteryIndex(state), identity);
    const points = counts.reduce((sum, n, i) => sum + n * i, 0);
    const possible = maxLevel * latest.size;
    const percent = (n, total) =>
      total ? Math.round((100 * n) / total) + "%" : "—";
    const seconds = Number.isFinite(session.seconds)
      ? Math.round(session.seconds)
      : null;
    app.innerHTML =
      title("学習結果") +
      `<section class="card result-body"><div class="result-metrics">
      <div><small>学習した問題</small><strong>${new Set(attempts.map(identity)).size}問</strong></div>
      <div><small>学習時間</small><strong>${seconds == null ? "—" : Math.floor(seconds / 60) + "分" + (seconds % 60) + "秒"}</strong></div>
      <div><small>正答率</small><strong>${percent(graded.filter((a) => outcome(a) === "correct").length, graded.length)}</strong></div></div>
      <div class="result-recall">${ring(possible ? Math.round(100 * points / possible) : 0, percent(points, possible), "習得率")}<div><h2>今回の問題の習得度</h2>${counts.map((count, i) =>
        count ? `<p><span>${i ? levelLabels[i] : "正解なし"}</span><strong>${count} 問</strong><small>${percent(count, latest.size)}</small></p>` : ""
      ).reverse().join("")}</div></div>${outcomeSummary(attempts)}
      <details><summary>間違い・スキップ（${missed.size}問）</summary>${[...new Map(wrong.map((a) => [identity(a), a])).values()].map((a) => `<p>${esc(a.prompt)}<br>${esc(a.correctAnswer)}</p>`).join("")}</details>
      <details><summary>復習対象（${weak.length}問）</summary>${weak.map((id) => `<p>${esc(attempts.find((a) => identity(a) === id).prompt)}</p>`).join("")}</details>
      <details><summary>回答の詳細</summary>${sessionHTML(session, false)}</details></section>
      <div class="result-actions">${missed.size ? '<button id="retry-missed" class="primary">間違えた問題を再挑戦</button>' : ""}<button id="repeat-session" ${missed.size ? "" : 'class="primary"'}>${session.practice ? "同じ条件でもう一度" : "同じ問題をもう一度"}</button><a class="button" href="#hub/home">ホームへ</a></div>`;
    const repeat = async (onlyMissed) => {
      if (study) {
        notify(
          "途中の学習があります。ホームから再開し、終了してから再挑戦してください。",
        );
        return;
      }
      try {
        const run = session.practice?.options || {
          ...defaultOptions,
          kind: "all",
          selectedIds: [...latest.keys()],
          direction: session.direction,
        };
        const config = session.practice?.config || state.settings;
        const selection = onlyMissed
          ? {
              ...run,
              kind: "all",
              sections: "",
              sentences: "",
              words: "",
              filter: "all",
              selectedIds: [...missed],
              count: "",
            }
          : run;
        await startStudy(
          selectItems(state, selection),
          config,
          selection,
          true,
        );
      } catch (e) {
        notify(e.message);
      }
    };
    $("#repeat-session").onclick = () => repeat(false);
    if ($("#retry-missed")) $("#retry-missed").onclick = () => repeat(true);
    mountDrawingPreviews();
  }
  function sessionHTML(s, summary = true) {
    const a = s.attempts;
    return `<section class="card"><h2>${fmt(s.started)}</h2><p>${directionLabel(s.direction)} · ${a.length} 回答${s.ended ? "" : " · 途中"}</p>${summary ? outcomeSummary(a) : ""}${a.map((x) => `<details><summary>${type(x)} ${x.number} · ${ratings[x.rating]} · ${{ correct: "正解", incorrect: "不正解", unknown: "保留", skip: "スキップ", timeout: "時間切れ" }[outcome(x)]} ${x.retry ? "（再挑戦）" : ""}</summary><p>${fmt(x.at)} · ヒント ${x.hints} ${x.hintUnit === "word" ? "語" : "文字"}</p><p>問題: ${esc(x.prompt)}</p>${x.inputMode === "handwriting" ? `<p>${x.answer ? "手書きの読み取り　" + esc(x.answer) : "回答：手書き"}</p>${drawingHTML(x.drawing, "保存した手書き回答")}` : `<p>回答: ${esc(x.answer || "（未回答）")}</p>`}<p>正解: ${esc(x.correctAnswer)}</p></details>`).join("")}</section>`;
  }
  function outcomeSummary(attempts) {
    if (!attempts.length) return '<p class="muted">回答はまだありません。</p>';
    const entries = [
      ["correct", "正解", "#a4ccbd"],
      ["incorrect", "不正解", "#a48d91"],
      ["unknown", "保留", "#7d898b"],
      ["skip", "スキップ", "#7a8797"],
      ["timeout", "時間切れ", "#a29a8f"],
    ]
      .map(([key, label, color]) => ({
        label,
        color,
        count: attempts.filter((a) => outcome(a) === key).length,
      }))
      .filter((e) => e.count);
    return `<div class="outcome-summary"><div class="bar" role="img" aria-label="${entries.map((e) => `${e.label} ${e.count}`).join(" / ")}">${entries.map((e) => `<span style="width:${(e.count / attempts.length) * 100}%;background:${e.color}"></span>`).join("")}</div><ul class="chart-legend">${entries.map((e) => `<li><i style="background:${e.color}" aria-hidden="true"></i>${e.label}<strong>${e.count}</strong></li>`).join("")}</ul></div>`;
  }
  function pickRange() {
    if (!rangeDraft) {
      const registered = new Set(state.items.map(identity));
      const previous =
        activeSelection(options) ??
        ([options.testKind, options.kind !== "word" && options.sentences, options.kind !== "sentence" && options.words].some(Boolean)
          ? selectItems(state, { ...options, filter: "all" }).map(identity)
          : []);
      rangeDraft = new Set(previous.filter((id) => registered.has(id)));
      rangeBrowse = {
        kind: options.kind === "word" ? "word" : "sentence",
        position: 0,
        query: "",
      };
    }
    search(true);
  }
  function selectionRow(i) {
    const id = identity(i);
    return `<label class="list-item range-item${rangeDraft.has(id) ? " selected" : ""}"><input type="checkbox" data-pick-id="${id}" aria-label="${type(i)} ${i.number}を選択" ${rangeDraft.has(id) ? "checked" : ""}><span class="item-body"><span class="item-number">${type(i)}${String(i.number).padStart(3, "0")}</span><span class="item-en">${esc(i.en)}</span><span class="item-ja">${esc(i.ja)}</span></span></label>`;
  }
  function search(picking = false) {
    if (isActive()) document.body.classList.add("browse-view");
    const view = picking ? rangeBrowse : browse;
    app.innerHTML =
      title(picking ? "学習範囲を選択" : "検索・一覧", picking ? "" : "") +
      (picking
        ? `<div class="range-toolbar card"><button id="selection-count" aria-pressed="false" aria-label="選択した問題だけを表示" aria-live="polite"></button><div class="row"><button id="confirm-range" class="primary">選択を確定</button><button id="cancel-range">キャンセル</button></div></div>`
        : "") +
      `<div class="browse-tools"><input id="query" type="search" aria-label="${geography ? "番号・問題・答え" : "番号・英語・日本語"}" placeholder="検索・#番号"><button id="browse-mode" type="button"></button></div><p class="search-summary" role="status" aria-live="polite"></p><section class="section-browser card" aria-label="教材一覧">${picking ? '<div class="row range-bulk"><button id="select-visible">表示中を全選択</button><button id="deselect-visible">表示中を解除</button><button id="clear-selection" aria-label="選択を全解除">全解除</button></div>' : ""}<div id="list"></div></section>`;
    $("#query").value = view.query;
    $(".browse-tools").insertAdjacentHTML(
      "afterend",
      '<div class="position-scale" data-no-swipe></div>',
    );
    const meter = positionScale($(".position-scale"), (index) => {
      view.position = index;
      update();
    });
    const list = $("#list");
    let follow = () => {};
    const pin = followRows(list, ".list-item", (row,index) => follow(row,index));
    const pageSize = 50;
    const update = () => {
      const q = view.query.trim().normalize("NFKC").toLowerCase();
      const registered = state.items.filter(i => view.pickedOnly
        ? rangeDraft.has(identity(i)) : i.kind === view.kind);
      const matches = registered.filter(itemMatcher(q));
      matches.sort((a,b) => a.kind.localeCompare(b.kind) || a.number - b.number);
      if (view.focusItem) {
        const n = Number(view.focusItem.split("/").at(-1));
        view.position = matches.findIndex(i => i.number === n);
      }
      const label = view.pickedOnly ? "選択した問題" : view.kind === "word" && !geography ? "単語・熟語" : labels[view.kind];
      view.position = Math.max(0, Math.min(matches.length - 1, view.position));
      const start = Math.floor(view.position / pageSize) * pageSize;
      const rows = matches.slice(start, start + pageSize);
      const sync = () => meter(matches.length, view.position, i => type(matches[i]) + matches[i].number, i => matches[i].en);
      sync();
      follow = (row, i) => {
        view.position = start + i;
        list.querySelector(".located")?.classList.remove("located");
        row.classList.add("located");
        sync();
      };
      const toggle = $("#browse-mode");
      const nextKind = view.kind === "sentence" ? "word" : "sentence";
      toggle.textContent = view.pickedOnly ? "一覧に戻る" : labels[view.kind] + " ⇄";
      toggle.setAttribute(
        "aria-label",
        view.pickedOnly ? "一覧に戻る" : `${labels[view.kind]}を表示中・${labels[nextKind]}に切り替え`,
      );
      $(".search-summary").textContent = q
        ? `${matches.length} / ${registered.length} 件`
        : `${registered.length} 件`;
      const empty = !registered.length
        ? `${label}はまだ登録されていません。`
        : `条件に合う${label}がありません。`;
      list.innerHTML = `<section class="section-stage library-group" data-kind="${view.kind}" data-swipe-surface aria-label="${label}の一覧">
          <div class="library-items">${rows.length ? rows.map(picking ? selectionRow : itemLink).join("") : `<div class="empty"><p>${empty}</p><p class="muted">${q ? "検索する言葉や番号を変えてみてください。" : "データ画面から登録できます。"}</p></div>`}</div></section>
          ${matches.length > pageSize ? `<div class="browse-pages"><button data-step="-1" ${!start?"disabled":""}>前へ</button><span>${start+1}〜${start+rows.length}件</span><button data-step="1" ${start+rows.length>=matches.length?"disabled":""}>次へ</button></div>` : ""}`;
      const target = list.querySelectorAll(".list-item")[view.position - start];
      if (target) {
        target.classList.add("located");
        list.scrollTop = Math.max(0, target.getBoundingClientRect().top - list.getBoundingClientRect().top + list.scrollTop - (list.clientHeight - target.offsetHeight) / 2);
      }
      pin();
      const move = step => {
        const next = start + step * pageSize;
        if(next < 0 || next >= matches.length) return false;
        view.position = next;
        update();
        return true;
      };
      const stepItem = step => {
        const next = view.position + step;
        if (next < 0 || next >= matches.length) return false;
        view.position = next;
        update();
        return true;
      };
      activeNavigation = {previous:()=>stepItem(-1), next:()=>stepItem(1)};
      list.querySelectorAll("[data-step]").forEach(b => b.onclick = () => move(Number(b.dataset.step)));
      if (picking) {
        const updateSelection = (changed = false) => {
          if (changed && view.pickedOnly) {
            if (!rangeDraft.size) view.pickedOnly = false;
            update();
            return;
          }
          $("#selection-count").disabled = !rangeDraft.size;
          $("#selection-count").setAttribute("aria-pressed", !!view.pickedOnly);
          $("#selection-count").setAttribute("aria-label", rangeDraft.size + "問を選択中・" + (view.pickedOnly ? "一覧に戻る" : "選択した問題だけを表示"));
          $("#selection-count").textContent = `${rangeDraft.size} 問を選択中`;
          $("#confirm-range").disabled = rangeDraft.size === 0;
          $("#clear-selection").disabled = rangeDraft.size === 0;
          $("#select-visible").disabled =
            !rows.length || rows.every((i) => rangeDraft.has(identity(i)));
          $("#deselect-visible").disabled = !rows.some((i) =>
            rangeDraft.has(identity(i)),
          );
          app.querySelectorAll("[data-pick-id]").forEach((input) => {
            input.checked = rangeDraft.has(input.dataset.pickId);
            input
              .closest(".range-item")
              .classList.toggle("selected", input.checked);
          });
        };
        app.querySelectorAll("[data-pick-id]").forEach(
          (input) =>
            (input.onchange = () => {
              if (input.checked) rangeDraft.add(input.dataset.pickId);
              else rangeDraft.delete(input.dataset.pickId);
              updateSelection(true);
            }),
        );
        $("#select-visible").onclick = () => {
          rows.forEach((i) => rangeDraft.add(identity(i)));
          updateSelection(true);
        };
        $("#deselect-visible").onclick = () => {
          rows.forEach((i) => rangeDraft.delete(identity(i)));
          updateSelection(true);
        };
        $("#clear-selection").onclick = () => {
          rangeDraft.clear();
          updateSelection(true);
        };
        updateSelection();
      }
    };
    $("#query").oninput = () => {
      view.position = 0;
      view.query = $("#query").value;
      update();
    };
    $("#browse-mode").onclick = () => {
      view.position = 0;
      if (view.pickedOnly) view.pickedOnly = false;
      else view.kind = view.kind === "sentence" ? "word" : "sentence";
      update();
    };
    if (picking) {
      $("#selection-count").onclick = () => {
        view.position = 0;
        view.pickedOnly = !view.pickedOnly;
        view.query = $("#query").value = "";
        update();
      };
      $("#cancel-range").onclick = () => {
        rangeDraft = null;
        go("setup");
      };
      $("#confirm-range").onclick = async () => {
        if (busy || !rangeDraft.size) return;
        const selectedIds = state.items
          .filter((i) => rangeDraft.has(identity(i)))
          .map(identity);
        if (selectedIds.length > 10000) {
          notify(
            "1回に選択できる学習範囲は10000問までです。選択を減らしてください。",
          );
          return;
        }
        const kinds = new Set(selectedIds.map((id) => id.split(":")[0]));
        const chosenOptions = {
          ...options,
          selectedIds,
          catalogOrder: false,
          testKind: null,
          kind: kinds.size === 2 ? "all" : [...kinds][0],
          sections: "",
          sentences: "",
          words: "",
        };
        if (
          await commit((s) => {
            s.settings.studyOptions = chosenOptions;
          })
        ) {
          options = chosenOptions;
          rangeDraft = null;
          go("setup");
        }
      };
    }
    update();
    if (!picking && view.focusItem) {
      const row = $(`a[href="${href(view.focusItem)}"]`);
      row?.focus({ preventScroll: true });
      row?.scrollIntoView({ block: "nearest" });
      delete view.focusItem;
    }
  }
  function itemLink(i) {
    const metadata = [
      i.kind === "word" ? i.partOfSpeech : "",
      i.favorite ? "★ お気に入り" : "",
    ].filter(Boolean);
    return `<a class="list-item" href="${href(`detail/${i.kind}/${i.number}`)}"><span class="item-number">${type(i)}${String(i.number).padStart(3, "0")}</span><span class="item-body"><span class="item-en">${esc(i.en)}</span><span class="item-ja">${esc(i.ja)}</span>${metadata.length ? `<span class="item-meta">${esc(metadata.join(" · "))}</span>` : ""}</span><span class="item-chevron" aria-hidden="true">›</span></a>`;
  }
  function answerVocabulary() {
    const item = current();
    const sentence = item.kind === "sentence"
      ? item
      : state.items.find(s => s.kind === "sentence" && wordInSentence(item, s));
    return sentence ? vocabularyList(sentence, true) : "";
  }
  function vocabularyList(sentence, inline = false) {
    const words = sentenceWords(sentence, state.items);
    if (inline && !words.length) return "";
    return `<section class="sentence-vocabulary" aria-labelledby="vocabulary-title"><h2 id="vocabulary-title">この例文の単語・熟語</h2>${
      words.length
        ? `<ul>${words
            .map((word) => {
              const form = word.sentenceForm;
              const content = `<span><strong lang="en">${esc(word.en)}</strong>${form && form.toLowerCase() !== word.en.toLowerCase() ? `<small>文中の形 <span lang="en">${esc(form)}</span></small>` : ""}</span><span>${esc(word.sentenceTranslation || word.ja)}</span>`;
              if (inline) return `<li class="review-word">${content}${favoriteStar(word, word.en + "をお気に入り")}</li>`;
              return `<li><a href="${href(`detail/word/${word.number}/in/${sentence.number}`)}">${content}<span aria-hidden="true">›</span></a></li>`;
            })
            .join("")}</ul>`
        : '<p class="muted">この例文に対応する単語はまだ登録されていません。</p>'
    }</section>`;
  }
  function detail(kind, number, origin, sentenceId) {
    activeNavigation = null;
    const item = state.items.find(
      (i) => i.kind === kind && i.number === Number(number),
    );
    if (!item) {
      app.innerHTML = title("未登録の問題です") + link("search", "一覧へ");
      return;
    }
    const source =
      !geography && kind === "word" && origin === "in"
        ? state.items.find(
            (i) => i.kind === "sentence" && i.number === Number(sentenceId),
          )
        : null;
    const sourceWords = source ? sentenceWords(source, state.items) : [];
    const fromSentence = sourceWords.some(
      (word) => word.number === item.number,
    );
    browse.kind = fromSentence ? "sentence" : kind;

    browse.focusItem = fromSentence
      ? `detail/sentence/${source.number}`
      : `detail/${kind}/${item.number}`;
    const items = fromSentence
      ? sourceWords
      : state.items
          .filter((i) => i.kind === kind)
          .sort((a, b) => a.number - b.number);
    const index = items.findIndex((i) => identity(i) === identity(item));
    const move = (step) => {
      const target = items[index + step];
      if (!target) return false;
      detailNavigationFocus = document.activeElement?.matches(
        "#detail-previous, #detail-next",
      )
        ? document.activeElement.id
        : null;
      go(
        `detail/${target.kind}/${target.number}${fromSentence ? `/in/${source.number}` : ""}`,
      );
      return true;
    };
    activeNavigation = { previous: () => move(-1), next: () => move(1) };
    app.innerHTML = `<div class="detail-bar"><a class="detail-back" href="${href(fromSentence ? `detail/sentence/${source.number}` : "search")}"><span aria-hidden="true">‹ </span>${fromSentence ? `例文 ${source.number}へ戻る` : "一覧へ"}</a><div class="detail-navigation"><button id="detail-previous" aria-label="前の${type(item)}" ${index === 0 ? "disabled" : ""}>←</button><span id="detail-position" class="section-position">${index + 1} / ${items.length}</span><button id="detail-next" aria-label="次の${type(item)}" ${index === items.length - 1 ? "disabled" : ""}>→</button></div></div><div class="detail-heading"><h1>${type(item)} ${item.number}</h1></div><div class="detail-content"><section class="card focus-card" data-swipe-surface aria-label="${type(item)} ${item.number}の詳細"><p class="prompt">${esc(item.en)}</p><p class="detail-translation">${esc(item.ja)}</p>${!geography && kind === "sentence" ? vocabularyList(item) : ""}<dl>${detailFields(item)}</dl>${masteryDetail(masteryIndex(state).get(identity(item)))}${!geography && item.sentenceNumber && !fromSentence && state.items.some((i) => i.kind === "sentence" && i.number === item.sentenceNumber) ? `<a class="source-sentence" href="${href(`detail/sentence/${item.sentenceNumber}`)}">対応する例文 ${item.sentenceNumber}を見る</a>` : ""}<div class="detail-actions"><button id="favorite" aria-pressed="${item.favorite}">${item.favorite ? "★ お気に入り解除" : "☆ お気に入り"}</button>${link(`edit/${kind}/${number}${fromSentence ? `/in/${source.number}` : ""}`, "編集")}</div></section>${
      item.kind === "sentence" && !geography
        ? ""
        : `<div class="grid">${directions
            .map((d) => {
              const r = state.records[key(item, d)];
              return `<section class="card"><h2>${directionLabel(d)}</h2><p>${r ? "前回の評価　" + ratings[r.rating] : "未学習"}</p>${r ? `<p>復習予定 ${fmt(r.due)}</p><p>${r.attempts} 回答 / 間違い ${r.mistakes} 回</p>` : ""}</section>`;
            })
            .join("")}</div>`
    }</div>`;
    $("#detail-previous").onclick = () => move(-1);
    $("#detail-next").onclick = () => move(1);
    if (detailNavigationFocus) {
      const control = $("#" + detailNavigationFocus);
      const target = control?.disabled ? $("h1") : control;
      if (target) {
        if (target.tagName === "H1") target.tabIndex = -1;
        target.focus({ preventScroll: true });
      }
      detailNavigationFocus = null;
    }
    $("#favorite").onclick = async () => {
      if (await toggleFavorite(identity(item))) {
        detail(kind, number, origin, sentenceId);
        $("#favorite")?.focus({ preventScroll: true });
      }
    };
  }
  function edit(kind, number, origin, sentenceId) {
    const existing = state.items.find(
        (i) => i.kind === kind && i.number === Number(number),
      ),
      item = existing || {
        kind: "sentence",
        number: "",
        section: 1,
        en: "",
        ja: "",
        aliasesEn: [],
        aliasesJa: [],
        related: [],
      };
    const returnRoute = existing
      ? `detail/${existing.kind}/${existing.number}${origin === "in" && /^\d+$/.test(sentenceId) ? "/in/" + sentenceId : ""}`
      : "data";
    app.innerHTML =
      `<a class="detail-back" href="${href(returnRoute)}">‹ 戻る</a>` +
      title(existing ? "問題を編集" : "問題を登録", "") +
      `<form id="edit-form"><div class="grid"><label>種類<select name="kind" ${existing ? "disabled" : ""}><option value="sentence" ${item.kind === "sentence" ? "selected" : ""}>${labels.sentence}</option><option value="word" ${item.kind === "word" ? "selected" : ""}>${geography ? labels.word : "単語・熟語"}</option></select></label><label>番号<input name="number" type="number" min="1" required value="${item.number}" ${existing ? "readonly" : ""}></label></div>${(geography
        ? [
            ["en", "問題"],
            ["ja", "答え"],
            ["aliasesJa", "別解（改行区切り）"],
            ["notes", "説明"],
          ]
        : [
            ["en", "英語"],
            ["ja", "主要な日本語の意味・訳"],
            ["aliasesEn", "英語の別解（改行区切り）"],
            ["aliasesJa", "日本語の別解（改行区切り）"],
            ["partOfSpeech", "品詞"],
            ["otherMeanings", "その他の意味（判定には使いません）"],
            ["notes", "説明"],
            ["synonyms", "類義語"],
            ["related", "番号なしの関連表現（改行区切り・出題対象外）"],
          ]
      )
        .map(
          ([f, label]) =>
            `<label>${label}<textarea name="${f}" ${["en", "ja"].includes(f) ? "required" : ""}>${esc(Array.isArray(item[f]) ? item[f].join("\n") : item[f] || "")}</textarea></label>`,
        )
        .join("")}<button class="primary">保存</button></form>`;
    const editor = $("#edit-form");
    editor.classList.add("paged-form");
    const fields = [...editor.querySelectorAll(":scope > label")];
    screenPages([
      ["問題と答え", [editor.querySelector(".grid"), ...fields.slice(0, 2)]],
      ["別解・補足", fields.slice(2)],
    ]);
    $("#edit-form").onsubmit = async (e) => {
      e.preventDefault();
      const form = e.currentTarget;
      const raw = {
        ...existing,
        ...Object.fromEntries(
          [
            "kind",
            "number",
            "en",
            "ja",
            "partOfSpeech",
            "otherMeanings",
            "notes",
            "synonyms",
          ]
            .filter((f) => form.elements[f])
            .map((f) => [f, form.elements[f].value]),
        ),
      };
      for (const f of ["aliasesEn", "aliasesJa", "related"])
        raw[f] = form.elements[f].value
          .split("\n")
          .map((v) => v.trim())
          .filter(Boolean);
      const parsed = validateItems([raw], state.items, !!existing);
      if (parsed.errors.length) {
        notify(parsed.errors.join("\n"));
        return;
      }
      if (
        await commit((s) => {
          if (existing)
            s.items[
              s.items.findIndex((i) => identity(i) === identity(existing))
            ] = parsed.items[0];
          else s.items.push(parsed.items[0]);
        })
      )
        go(existing ? returnRoute : `detail/${raw.kind}/${raw.number}`);
    };
  }
  function kindProgress(kind, index) {
    const items = state.items.filter(i => i.kind === kind);
    const started = items.filter(i => index.has(identity(i))).length;
    const done = items.filter(i => level(index.get(identity(i))) === maxLevel).length;
    return `<section class="card"><h2>${labels[kind]}の進捗</h2><p>習得 ${done} / ${items.length} 件</p>
      <progress aria-label="${labels[kind]}の習得" max="${items.length || 1}" value="${done}"></progress>
      <p>未学習 ${items.length-started} 件 · 学習中 ${started-done} 件</p>
      ${items.length ? `<a class="button" href="${href("search")}" data-browse-kind="${kind}">${labels[kind]}を見る</a>` : ""}</section>`;
  }
  function progress() {
    const index = masteryIndex(state);
    const counts = levelCounts(state.items, index, identity);
    const total = state.items.length || 1;
    app.innerHTML =
      title("履歴・進捗") +
      `<section class="card"><h2>直近7日の学習量</h2>${weekBars(weekActivity(state.sessions))}</section><section class="card"><h2>習得状況</h2><div class="bar" role="img" aria-label="${levelLabels.map((r, i) => r + " " + counts[i] + "件").join("、")}">${counts.map((n, i) => `<span style="width:${(n / total) * 100}%;background:${levelColors[i]}"></span>`).join("")}</div><ul class="chart-legend">${levelLabels.map((r, i) => `<li title="${Math.round((counts[i] / total) * 100)}%"><i style="background:${levelColors[i]}" aria-hidden="true"></i>${r}<strong>${counts[i]}</strong></li>`).join("")}</ul><details class="compact-help"><summary>集計の見方</summary><p>回答回数は再挑戦を含みます。習得度は全方向の正解数で決まります。カードでは「覚えた」を1正解とし、5回で上限です。不正解でも下がりません。</p></details></section><div class="grid">${[
        "sentence",
        "word",
      ]
        .map(
          (kind) =>
            kindProgress(kind, index),
        )
        .join("")}</div><h2>学習履歴</h2>${
        state.sessions.length
          ? [...state.sessions]
              .reverse()
              .map((session) => sessionHTML(session))
              .join("")
          : '<p class="empty">まだ履歴がありません。</p>'
      }`;
    app.querySelectorAll("[data-browse-kind]").forEach(a => a.onclick = () => {
      Object.assign(browse, {kind:a.dataset.browseKind, query:"", position:0, focusItem:null});
    });
    const [weekly, mastery] = app.querySelectorAll(":scope > .card");
    const historyTitle = app.querySelector(":scope > h2");
    const history = [...app.children].slice(
      [...app.children].indexOf(historyTitle),
    );
    screenPages([
      ["学習の概要", [weekly, mastery]],
      ["種類別の進捗", [app.querySelector(":scope > .grid")]],
      ["学習履歴", history],
    ]);
    mountDrawingPreviews();
  }
  function data() {
    app.innerHTML =
      title("データ管理", `${state.items.length} 件登録済み`) +
      `<section class="card"><h2>教材JSONの手動インポート</h2><ol class="flow-steps" aria-label="インポートの流れ"><li>ファイルを選ぶ</li><li>内容を確認</li><li>登録する</li></ol>${geography ? "" : '<details class="compact-help"><summary>登録ルール</summary><p>青文字の見出しと主要な訳をそのまま登録。関連語は出題対象外です。CSV・個別編集も利用できます。</p></details>'}<label>登録方法<select id="import-mode"><option value="add">追加（同じ番号があれば中止）</option><option value="update">追加・更新（同じ番号の教材だけ更新）</option></select></label><label>ファイル<input id="import-file" type="file" ${geography ? "" : 'accept=".json,.csv,application/json,text/csv"'}></label><label>または貼り付け<textarea id="import-text" spellcheck="false"></textarea></label>${geography ? "" : '<label>形式<select id="import-format"><option value="json">JSON</option><option value="csv">CSV</option></select></label>'}<button id="preview-import" class="primary">取り込み前に確認</button></section><section class="card"><h2>登録・編集</h2><div class="row">${link("edit", "1件ずつ登録")}${link("search", "検索して編集")}${geography ? "" : '<button id="demo" class="quiet-action">開発用の架空データを追加</button>'}</div>${geography ? "" : '<p class="muted">サンプルは教材の内容を含みません。</p>'}</section><section class="card"><h2>全データバックアップ・復元</h2><button id="export">JSONバックアップを保存</button><p class="muted">教材・履歴・設定をまとめて保存します。</p><details class="study-disclosure"><summary>バックアップから復元</summary><label>バックアップを選択<input id="backup-file" type="file" accept=".json,application/json"></label><label>復元方法<select id="restore-mode"><option value="merge">追加統合（既存問題・設定を優先）</option><option value="replace">既存データを消して完全復元</option></select></label><label>またはバックアップJSONを貼り付け<textarea id="backup-text"></textarea></label><button id="preview-backup">復元前に確認</button><details class="compact-help"><summary>復元時の注意</summary><p>復元すると途中の学習は終了します。追加統合では既存の問題・設定を優先し、履歴の重複を防ぎます。復習記録は新しい更新を採用します。</p></details></details></section><div id="preview"></div>${help()}`;
    const sections = app.querySelectorAll(":scope > .card");
    screenPages([
      ["教材の取り込み", [sections[0]]],
      ["登録・編集", [sections[1]]],
      [
        "バックアップ・復元",
        [sections[2], app.querySelector(":scope > details")].filter(
          (node) => node?.parentElement === app,
        ),
      ],
    ]);
    if ($("#demo"))
      $("#demo").onclick = async () => {
        if (
          await commit((s) => {
            for (const item of demoItems)
              if (!s.items.some((i) => identity(i) === identity(item)))
                s.items.push(item);
          })
        )
          data();
      };
    $("#export").onclick = () => {
      const { activeStudy: checkpoint, ...backup } = state;
      const blob = new Blob(
          [
            JSON.stringify(
              geography ? { ...backup, subject: "geography" } : backup,
              null,
              2,
            ),
          ],
          {
            type: "application/json",
          },
        ),
        url = URL.createObjectURL(blob),
        a = document.createElement("a");
      a.href = url;
      a.download = `${geography ? "geography" : "duo"}-backup-${day()}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    };
    const clearImportPreview = () => {
      importPreview = null;
      $("#preview").innerHTML = "";
    };
    for (const selector of [
      "#import-text",
      "#import-format",
      "#import-mode",
      "#backup-text",
      "#restore-mode",
    ])
      $(selector)?.addEventListener("input", clearImportPreview);
    function bindFileInput(input, text, preview, maxMB, format) {
      input.onchange = async () => {
        clearImportPreview();
        const file = input.files[0];
        text.value = "";
        preview.disabled = !!file;
        if (!file) return;
        const current = () => input.isConnected && input.files[0] === file;
        try {
          if (file.size > maxMB * 1024 * 1024)
            throw Error(`ファイルは${maxMB}MB以下にしてください。`);
          const contents = await file.text();
          if (!current() || text.value) return;
          text.value = contents;
          if (format)
            format.value = file.name.toLowerCase().endsWith(".csv")
              ? "csv"
              : "json";
        } catch (e) {
          if (current()) notify(e.message);
        } finally {
          if (current()) preview.disabled = false;
        }
      };
    }
    bindFileInput(
      $("#import-file"),
      $("#import-text"),
      $("#preview-import"),
      10,
      $("#import-format"),
    );
    bindFileInput(
      $("#backup-file"),
      $("#backup-text"),
      $("#preview-backup"),
      20,
    );
    $("#preview-import").onclick = () => {
      try {
        const text = $("#import-text").value;
        if (!text.trim())
          throw Error("教材ファイルを選ぶか、内容を貼り付けてください。");
        const raw =
          $("#import-format")?.value === "csv"
            ? parseCSV(text)
            : JSON.parse(text);
        const mode = $("#import-mode").value;
        const parsed = prepareImport(
          geography ? parseGeography(raw) : raw,
          state.items,
          mode,
        );
        importPreview = {
          kind: "items",
          value: parsed.items,
          mode,
          added: parsed.added,
          updated: parsed.updated,
          errors: [],
        };
        showPreview();
      } catch (e) {
        const message =
          e instanceof SyntaxError
            ? "JSONの括弧・カンマ・引用符を確認してください。"
            : e.message;
        importPreview = {
          kind: "items",
          value: [],
          mode: $("#import-mode").value,
          added: 0,
          updated: 0,
          errors: [message],
        };
        showPreview();
        notify("取り込み形式エラー: " + message);
      }
    };
    $("#preview-backup").onclick = () => {
      clearImportPreview();
      try {
        const raw = JSON.parse($("#backup-text").value);
        if (
          geography
            ? raw?.subject !== "geography"
            : raw?.subject === "geography"
        )
          throw Error("現在の科目のバックアップを選んでください。");
        const value = validateBackup(raw);
        importPreview = {
          kind: "backup",
          value,
          mode: $("#restore-mode").value,
          errors: [],
        };
        showPreview();
      } catch (e) {
        notify("バックアップ形式エラー: " + e.message);
      }
    };
  }
  function showPreview() {
    const p = importPreview,
      items = p.kind === "items" ? p.value : p.value.items;
    const preview = $("#preview");
    const trigger = $(
      p.kind === "items" ? "#preview-import" : "#preview-backup",
    );
    trigger.closest("section").after(preview);
    preview.innerHTML = `<section class="card"><h2 tabindex="-1">${p.kind === "items" ? "登録プレビュー" : p.mode === "replace" ? "完全復元：既存データを削除します" : "追加統合プレビュー"}</h2><p>${p.kind === "items" ? `追加 ${p.added}件・更新 ${p.updated}件 / ` : ""}${items.length} 問${p.kind === "backup" ? ` / ${p.value.sessions.length} 学習履歴 / ${Object.keys(p.value.records).length} 復習記録` : ""}</p>${p.errors.length ? `<pre class="wrong">${p.errors.map(esc).join("\n")}</pre><p>エラーを修正してください。一部だけの登録は行いません。</p>` : ""}<div class="scroll"><table><thead><tr><th>種類・番号</th><th>${labels.question}</th><th>${labels.answer}</th></tr></thead><tbody>${items.map((i) => `<tr><td>${type(i)} ${i.number}</td><td>${esc(i.en)}${!geography && i.sentenceNumber ? `<small> / 例文 ${i.sentenceNumber}</small>` : ""}</td><td>${esc(i.ja)}${(i.relatedWords || []).map((r) => `<p>関連語: ${esc(r.en)}：${esc(r.ja)}</p>`).join("")}</td></tr>`).join("")}</tbody></table></div>${p.kind === "backup" ? `<p>設定: 1日 ${p.value.settings.goal}問 / 復習間隔 ${p.value.settings.intervals.join(", ")}日</p>` : ""}${p.kind === "backup" && p.mode === "replace" ? '<label><input id="confirm-replace" type="checkbox">既存データを消すことを確認しました</label>' : ""}<button id="apply-import" class="${p.kind === "backup" && p.mode === "replace" ? "destructive" : "primary"}" ${p.errors.length || (!items.length && p.kind === "items") ? "disabled" : ""}>${p.kind === "items" ? "この内容を登録" : "この内容で復元"}</button><button id="cancel-import">キャンセル</button></section>`;
    preview.querySelector("h2").focus({ preventScroll: true });
    preview.scrollIntoView({ block: "start" });
    $("#cancel-import").onclick = () => {
      trigger.focus();
      importPreview = null;
      $("#preview").innerHTML = "";
    };
    $("#apply-import").onclick = async () => {
      if (
        p.kind === "backup" &&
        p.mode === "replace" &&
        !$("#confirm-replace").checked
      ) {
        notify("完全復元の確認チェックを入れてください。");
        return;
      }
      if (study && p.kind === "items") {
        notify("学習を終了してから教材を登録してください。");
        return;
      }
      if (
        await commit((s) => {
          if (p.kind === "items") {
            applyImport(s, p.value, p.mode);
          } else {
            const result =
              p.mode === "replace" ? p.value : mergeBackup(s, p.value);
            Object.assign(s, result);
            delete s.activeStudy;
          }
        })
      ) {
        if (p.kind === "backup") {
          study = null;
          lastResult = null;
          options = {
            ...defaultOptions,
            ...state.settings.studyOptions,
            sections: "",
            ...(state.settings.studyOptions?.filter === "review" ? { filter: "all" } : {}),
            ...(geography ? { direction: "en-ja" } : {}),
            answerMode: state.settings.answerMode,
          };
        }
        importPreview = null;
        data();
        notify("保存しました。", "success");
      }
    };
  }
  function settings() {
    const s = state.settings;
    app.innerHTML =
      title("設定") +
      versionCard() +
      `<form id="settings-form"><section class="card"><label>1日の学習目標（回答数）<input name="goal" type="number" min="1" max="1000" value="${s.goal}" required></label>${timingFields(s)}</section><section class="card"><h2>${geography ? "回答の表記ゆれ" : "英語回答の表記ゆれ"}</h2>${[
        ["ignoreCase", "大小文字を区別しない"],
        ["ignoreSpaces", "余分な空白をまとめる"],
        ["ignorePunctuation", "句読点を無視する"],
      ]
        .map(
          ([f, l]) =>
            `<label><input type="checkbox" name="${f}" ${s[f] ? "checked" : ""}>${l}</label>`,
        )
        .join(
          "",
        )}<details class="compact-help"><summary>判定の補足</summary><p>全角英数字・前後の空白は自動調整。意味が同じ別の表現は自己採点で調整できます。</p></details></section><section class="card"><h2>復習間隔（日）</h2><div class="grid">${ratings.map((r, i) => `<label>${r}<input name="interval${i}" type="number" min="1" max="365" value="${s.intervals[i]}" required></label>`).join("")}</div><details class="compact-help"><summary>復習間隔について</summary><p>「覚えた」が続くと最大8倍に延長。設定変更は次の評価から反映します。</p></details></section><button class="primary">設定を保存</button></form><section class="card"><h2>端末ストレージ</h2><p id="storage-estimate">確認中…</p><button id="persist">永続保存をリクエスト</button><p class="muted">バックアップは定期的に保存してください。</p></section>${help()}`;
    const form = $("#settings-form");
    form.classList.add("paged-form");
    const [timing, grading, intervals] =
      form.querySelectorAll(":scope > section");
    screenPages([
      ["学習目標・時間", [timing]],
      ["採点・復習", [grading, intervals]],
      [
        "アプリ・端末",
        [
          $(".version-card"),
          app.querySelector(":scope > section:last-of-type"),
          app.querySelector(":scope > details"),
        ],
      ],
    ]);
    $("#settings-form").onsubmit = async (e) => {
      e.preventDefault();
      try {
        const f = e.currentTarget;
        const settings = {
          ...readTiming(f, s),
          goal: Number(f.elements.goal.value),
          intervals: [0, 1, 2].map((i) =>
            Number(f.elements["interval" + i].value),
          ),
          ...Object.fromEntries(
            ["ignoreCase", "ignoreSpaces", "ignorePunctuation"].map((k) => [
              k,
              f.elements[k].checked,
            ]),
          ),
        };
        validateSettings(settings);
        if (await commit((state) => (state.settings = settings)))
          notify("設定を保存しました。", "success");
      } catch (e) {
        notify(e.message);
      }
    };
    navigator.storage
      ?.estimate?.()
      .then((v) => {
        if ($("#storage-estimate"))
          $("#storage-estimate").textContent =
            `使用量 約${Math.round((v.usage || 0) / 1024)} KB / 容量 約${Math.round((v.quota || 0) / 1024 / 1024)} MB`;
      })
      .catch(() => {});
    if (!navigator.storage?.estimate)
      $("#storage-estimate").textContent =
        "このブラウザでは容量を取得できません。";
    $("#persist").onclick = async () => {
      try {
        const ok = await navigator.storage?.persist?.();
        notify(
          ok
            ? "永続保存が許可されました。"
            : "永続保存は許可されませんでした。JSONバックアップを利用してください。",
          ok ? "success" : "error",
        );
      } catch {
        notify("永続保存を利用できません。バックアップを保存してください。");
      }
    };
  }

  let opening;
  async function render(route, parts) {
    if (!state) {
      app.innerHTML = title(geography ? "地理総合" : "ホーム", "読み込み中…");
      opening ??= storage
        .open()
        .then((stored) => {
          state = stored;
          state.settings = { ...defaults, ...state.settings };
          options = {
            ...defaultOptions,
            ...state.settings.studyOptions,
            sections: "",
            ...(state.settings.studyOptions?.filter === "review" ? { filter: "all" } : {}),
            ...(geography ? { direction: "en-ja" } : {}),
            answerMode: state.settings.answerMode,
          };
          storageReady = true;
          restoreStudy();
        })
        .catch((error) => {
          state = emptyState();
          notify(storageMessage(error));
        });
      const hash = location.hash;
      await opening;
      if (!isActive() || hash !== location.hash) return;
    }
    activeNavigation = null;
    if (route !== "pick-range") rangeDraft = null;
    if (route !== "detail") detailNavigationFocus = null;
    if (route !== "learn") pauseForLeaving();
    disposeCanvases();
    if (["setup", "home", "schedule", "test-range"].includes(route)) {
      const hash = location.hash;
      try {
        const { library } = await librarySnapshot(["library"]);
        testPresets = library
          ? library.tests
              .filter((t) => t.course === (geography ? "geography" : "en"))
              .map((t) => ({
                id: t.id,
                label: t.title,
                type: t.type,
                date: t.date,
                kind: t.kind,
                start: t.from,
                end: t.to,
              }))
          : geography
            ? []
            : schedulePresets;
      } catch {
        testPresets = geography ? [] : schedulePresets;
      }
      if (!isActive() || location.hash !== hash) return;
    }
    const screen = Object.hasOwn(screens, route) ? screens[route] : home;
    screen(...parts);
  }
  const screens = {
    home,
    quick: quickStart,
    resume,
    "test-range": (part = "", testId = "") => {
      const [kind, from, to] = part.split(":");
      if (
        !["word", "sentence"].includes(kind) ||
        !/^\d+$/.test(from) ||
        !/^\d+$/.test(to)
      ) {
        setup();
        return;
      }
      options = {
        ...options,
        kind,
        filter: "all",
        count: "",
        sections: "",
        testKind: geography ? null : kind,
        sentences: kind === "sentence" ? from + "-" + to : "",
        words: kind === "word" ? from + "-" + to : "",
        selectedIds: null,
      };
      window.history.replaceState(
        {
          returnTo: "calendar",
          testId: testPresets.some((p) => p.id === testId) ? testId : null,
        },
        "",
        href("setup"),
      );
      setup(undefined, true);
    },
    setup,
    daily,
    review,
    schedule,
    learn,
    result,
    search: () => search(),
    "pick-range": pickRange,
    progress,
    data,
    settings,
    detail,
    edit,
    section: () => location.replace(href("search")),
  };
  return {
    app,
    render,
    pauseForLeaving,
    disposeCanvases,
    onLearn,
    previous: () => isActive() && (activeNavigation?.previous() ?? false),
    next: () => isActive() && (activeNavigation?.next() ?? false),
    tick() {
      if (!isActive() || !onLearn()) return;
      advanceClock();
      updateClockUI();
    },
    invalidate() {
      state = null;
      study = null;
      opening = null;
      storageReady = false;
    },
    busy: () => busy,
    hasStudy: () => !!study,
  };
}
