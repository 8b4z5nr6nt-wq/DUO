import { level, levelCounts, levelLabel, levelLabels, masteryIndex, maxLevel, tally } from "./mastery.js";
import { screenPages } from "./screen-pages.js";
import { createStorage, storageMessage } from "./storage.js";
import { bindCardSwipe, bindCardTap, showCardAnswer } from "./swipe.js";
import { day } from "./core.js";
import {
  historyCategories,
  historyQueue,
  historySettings,
  isHistoryCategory,
  readHistoryBackup,
  subjects,
  keyOf,
  readSubjectCards,
  cardLimit,
} from "./card-model.js";
import { renderHistoryScreen } from "./history-screens.js";
const fileLimit = 10 * 1024 * 1024;

export function subjectPicker() {
  return `<section class="subject-picker"><h1>科目を選ぶ</h1><div class="subject-grid">
    <a class="subject-tile subject-tile-english" href="#home"><strong>英</strong><span>英語</span></a>
    <a class="subject-tile" data-subject-theme="ja" href="#subject/ja"><strong>国</strong><span>現代文・古文単語</span></a>
    <a class="subject-tile" data-subject-theme="geography" href="#subject/geography"><strong>地</strong><span>地理総合</span></a>
    <a class="subject-tile" data-subject-theme="history" href="#subject/history"><strong>歴</strong><span>歴史総合</span></a>
  </div></section>`;
}

export function createSubjectScreens(app, esc, notify, versionCard) {
  const contexts = new Map();
  const find = (selector) => app.querySelector(selector);
  let renderId = 0;

  async function render(id, screen = "", part = "", origin = "") {
    const token = ++renderId;
    const hash = location.hash;
    const isCurrent = () => token === renderId && location.hash === hash;
    if (!Object.hasOwn(subjects, id)) {
      app.innerHTML = subjectPicker();
      return;
    }
    const subject = subjects[id];
    const base = `#subject/${id}`;
    const heading = `<h1>${subject.name}</h1>`;
    let context = contexts.get(id);
    if (!context) {
      const storage = createStorage(`subject:${id}`, () => ({
        cards: [],
        ratings: {},
      }));
      context = {
        storage,
        loading: storage.open(),
        deck: "all",
        session: null,
        busy: false,
      };
      contexts.set(id, context);
    }
    if (!context.state) {
      app.innerHTML = heading + '<p role="status">読み込み中…</p>';
      try {
        context.state = await context.loading;
        context.deck = context.state.selectedDeck || "all";
        context.session = context.state.activeSession || null;
      } catch (error) {
        contexts.delete(id);
        if (isCurrent()) {
          app.innerHTML = heading + "<p>教材を開けませんでした。</p>";
          notify(storageMessage(error));
        }
        return;
      }
      if (!isCurrent()) return;
    }
    const { state } = context;
    async function save(next) {
      if (context.busy) return false;
      context.busy = true;
      try {
        await context.storage.save(next);
        context.state = next;
        return true;
      } catch (error) {
        if (isCurrent()) notify(storageMessage(error));
        return false;
      } finally {
        context.busy = false;
      }
    }
    const go = (page = "") => {
      const target = base + (page ? "/" + page : "");
      if (["quick", "resume"].includes(screen)) location.replace(target);
      else location.hash = target;
    };
    const back = `<a class="button" href="${base}">${subject.name}のホーム</a>`;
    if (id === "ja" && screen === "settings") {
      app.innerHTML = heading + versionCard() + back;
      return;
    }
    const isHistory = id === "history";
    const mastery = masteryIndex(state);
    const queue = state.cards.filter(
      (card) => context.deck === "all" || card.deck === context.deck,
    );
    function start() {
      if (context.busy || context.session) return;
      const cards = isHistory
        ? historyQueue(context.state)
        : [...queue].sort(
            (a, b) => a.deck.localeCompare(b.deck) || a.number - b.number,
          );
      if (!cards.length) {
        notify(
          "この条件で出題できるカードがありません。学習設定をご確認ください。",
        );
        return;
      }
      beginSession(cards);
    }
    async function beginSession(cards) {
      if (context.session || context.busy) return;
      const session = {
        started: Date.now(),
        queue: cards,
        index: 0,
        revealed: false,
        totals: [0, 0, 0],
        byDay: {},
      };
      if (!(await save({ ...context.state, activeSession: session }))) return;
      context.session = session;
      if (!isCurrent()) return;
      if (screen === "learn") void render(id, screen);
      else go("learn");
    }
    if (screen === "quick" || screen === "resume") {
      if (context.session) {
        if (context.session.paused) {
          const changed = { ...context.session, paused: false };
          if (
            !(await save({ ...state, activeSession: changed })) ||
            !isCurrent()
          )
            return;
          context.session = changed;
        }
        location.replace(base + "/learn");
      } else if (
        screen === "quick" &&
        queue.length &&
        (!isHistory || historyQueue(state).length)
      )
        start();
      else location.replace(base);
      return;
    }
    if (["review", "test-range", "catalog-range"].includes(screen) && context.session) {
      app.innerHTML =
        heading +
        `<p>途中の学習を記録して終了すると、新しい範囲を開始できます。</p><a class="button primary" href="${base}/resume">途中の学習を再開</a>`;
      return;
    }
    if (screen === "review") {
      const selected = state.cards.filter((card) =>
        [0, 1].includes(state.ratings[keyOf(card)]),
      );
      app.innerHTML =
        heading +
        `<h2>復習</h2><p>対象 ${selected.length}問</p><button class="primary" id="weak-start" ${selected.length ? "" : "disabled"}>復習を開始</button>`;
      find("#weak-start").onclick = () => beginSession(selected);
      return;
    }
    if (screen === "catalog-range") {
      const range = history.state?.catalogRange;
      const ids = new Set(Array.isArray(range) ? range : []);
      const byId = new Map(state.cards.map(card => [keyOf(card), card]));
      const selected = [...ids].map(id => byId.get(id)).filter(Boolean);
      const from = history.state?.catalogSource === "#hub/catalog" ? "#hub/catalog" : "#hub/catalog/" + id;
      const valid = selected.length && selected.length === ids.size;
      app.innerHTML = heading + `<section class="card"><h2>一覧で選んだ範囲</h2>
        <p>${valid ? "対象 " + selected.length + "問" : "一覧で範囲を選び直してください。"}</p>
        ${valid ? '<button class="primary" id="catalog-start">学習を開始</button>' : ""}
        <a class="button" href="${from}">一覧に戻る</a></section>`;
      if (valid) find("#catalog-start").onclick = () => beginSession(selected);
      return;
    }
    if (screen === "test-range") {
      const [deck, lo, hi] = part.split(":");
      const selected = state.cards.filter(
        (c) =>
          c.deck === deck && c.number >= Number(lo) && c.number <= Number(hi),
      );
      app.innerHTML =
        heading +
        `<section class="card"><h2>テスト範囲</h2><p>番号 ${Number(lo)}〜${Number(hi)} · 対象 ${selected.length}問</p><button id="test-study" class="primary" ${selected.length ? "" : "disabled"}>学習を開始</button></section>`;
      find("#test-study").onclick = () => beginSession(selected);
      return;
    }
    if (
      isHistory &&
      renderHistoryScreen(screen, {
        app,
        part,
        origin,
        context,
        state,
        esc,
        save,
        notify,
        isCurrent,
        start,
        versionCard,
      })
    )
      return;

    if (screen === "data") {
      app.innerHTML =
        (isHistory ? "<h1>データ管理</h1>" : heading) +
        `<section class="card subject-import"><h2>教材JSONの取り込み</h2>
        <label>JSONファイル（.json・.txt）<input id="subject-file" type="file"></label>
        <label>またはJSONを貼り付け<textarea id="subject-json" spellcheck="false"></textarea></label>
        <div id="subject-confirmation" aria-live="polite"></div>
        <div class="row"><button id="subject-preview" type="button">取り込み前に確認</button>
        <button id="subject-template" type="button">JSONのひな形</button></div></section>
        ${isHistory ? `<section class="card"><h2>バックアップ</h2><p>教材・評価・履歴・設定を保存します。復元は上の取り込みから行えます。</p><button id="history-backup" type="button">バックアップを保存</button></section>` : ""}${back}`;
      if (isHistory) {
        const [materials, backup] = app.querySelectorAll(":scope > section");
        screenPages([
          ["教材の取り込み", [materials]],
          ["バックアップ", [backup]],
        ]);
      }
      if (isHistory)
        find("#history-backup").onclick = () => {
          const current = context.state;
          downloadJSON("history-backup.json", {
            format: "history-backup",
            version: 1,
            subject: id,
            cards: current.cards,
            ratings: current.ratings,
            attempts: current.attempts ?? [],
            settings: historySettings(current),
          });
        };
      const file = find("#subject-file");
      const input = find("#subject-json");
      const confirmation = find("#subject-confirmation");
      let previewId = 0;
      file.addEventListener("change", () => {
        input.value = "";
        void preview();
      });
      input.addEventListener("input", () => {
        previewId++;
        file.value = "";
        confirmation.replaceChildren();
      });
      find("#subject-template").onclick = () => downloadTemplate(id);
      find("#subject-preview").onclick = preview;
      async function preview() {
        const current = ++previewId;
        const canShow = () => current === previewId && isCurrent();
        const selected = file.files[0];
        const pasted = input.value;
        confirmation.replaceChildren();
        try {
          if (!selected && !pasted.trim())
            throw Error("ファイルを選ぶか、JSONを貼り付けてください。");
          if (
            selected
              ? selected.size > fileLimit
              : new Blob([pasted]).size > fileLimit
          )
            throw Error("JSONは10MB以下にしてください。");
          const text = selected ? await selected.text() : pasted;
          if (!canShow()) return;
          let raw;
          try {
            const contents = text.trim();
            const fenced = contents.match(
              /^```(?:json|text|txt)?[ \t]*\r?\n([\s\S]*?)\r?\n```$/i,
            );
            raw = JSON.parse(fenced?.[1] ?? contents);
          } catch {
            throw Error(
              "JSONを読み取れません。ファイルまたは貼り付けた内容を確認してください。",
            );
          }
          const backup = isHistory && raw?.format === "history-backup";
          const cards = readSubjectCards(raw, id, backup);
          const restore = backup ? readHistoryBackup(raw, cards) : null;
          const merged = new Map(
            context.state.cards.map((card) => [keyOf(card), card]),
          );
          const categories = new Map();
          let added = 0;
          let uncategorized = 0;
          for (const card of cards) {
            const key = keyOf(card);
            const existing = merged.get(key);
            if (!existing) added++;
            if (isHistory && !backup) {
              const category =
                card.category ?? existing?.category ?? "uncategorized";
              categories.set(category, (categories.get(category) ?? 0) + 1);
              if (!existing && category === "uncategorized") uncategorized++;
            }
            merged.set(key, card);
          }
          if (merged.size > cardLimit)
            throw Error("登録できるカードは科目ごとに10,000件までです。");
          const updated = backup ? 0 : cards.length - added;
          confirmation.innerHTML = `<p>追加 ${added}件 · 更新 ${updated}件</p>
            ${
              categories.size
                ? `<ul class="subject-import-categories" aria-label="取り込むカードの分類">${Object.entries(
                    historyCategories,
                  )
                    .filter(([value]) => categories.has(value))
                    .map(
                      ([value, label]) =>
                        `<li>${label} ${categories.get(value)}件</li>`,
                    )
                    .join("")}</ul>`
                : ""
            }
            ${uncategorized ? `<p>新規 ${uncategorized} 件は「未分類」に入ります。</p>` : ""}
            ${restore ? "<p>既存のカード・評価・設定を優先し、未登録のカードと履歴を追加します。</p>" : `<p>最初のカード</p><p class="subject-import-sample">${esc(cards[0].question)} → ${esc(cards[0].answer)}</p>`}
            <button id="subject-import" type="button" class="primary">${restore ? "バックアップを追加統合" : "この内容を登録"}</button>`;
          find("#subject-import").onclick = async (event) => {
            const commit = event.currentTarget;
            commit.disabled = true;
            // Rebuild from the current state in case a previous write completed during preview.
            const next = new Map(
              context.state.cards.map((card) => [keyOf(card), card]),
            );
            for (const card of cards) {
              const key = keyOf(card);
              if (restore && next.has(key)) continue;
              next.set(key, { ...next.get(key), ...card });
            }
            const nextState = { ...context.state, cards: [...next.values()] };
            if (restore) {
              const attempts = new Map(
                restore.attempts.map((item) => [item.id, item]),
              );
              for (const item of nextState.attempts ?? [])
                attempts.set(item.id, item);
              nextState.attempts = [...attempts.values()];
              nextState.ratings = { ...restore.ratings, ...nextState.ratings };
              nextState.settings ??= restore.settings;
            }
            if (await save(nextState)) {
              if (isCurrent()) go();
            } else commit.disabled = false;
          };
        } catch (error) {
          if (canShow()) confirmation.textContent = error.message;
        }
      }
      return;
    }

    if (screen === "result" && state.lastSession) {
      const session = state.lastSession;
      const counts = levelCounts(session.queue.slice(0, session.index), mastery, keyOf);
      const weak = session.queue
        .slice(0, session.index)
        .filter((answered) => context.state.ratings[keyOf(answered)] < 2);
      app.innerHTML =
        heading +
        `<section class="card"><h2>学習結果</h2><p>${session.index}問 · セッション時間 ${Math.max(0, Math.round(((session.ended || Date.now()) - session.started) / 60000))}分</p><h3>今回の問題の習得度</h3><p>${counts.map((n,i) => n ? `${i ? levelLabels[i] : "正解なし"}　${n}枚` : "").filter(Boolean).join(" · ")}</p><h3>今回の自己評価</h3><p>覚えた ${session.totals[2]} · 微妙 ${session.totals[1]} · 覚えていない ${session.totals[0]}</p><div class="row">${weak.length ? `<button id="subject-retry" class="primary" type="button">苦手な${weak.length}枚をもう一度</button>` : ""}<button id="subject-repeat">同じ範囲でもう一度</button>${back}</div></section>`;
      find("#subject-repeat").onclick = () => beginSession(session.queue);
      const retry = find("#subject-retry");
      if (retry) retry.onclick = () => beginSession(weak);
      return;
    }
    if (screen === "learn" && context.session) {
      let session = context.session;
      const card = session.queue[session.index];
      async function showResult() {
        const completed = { ...session, ended: Date.now() };
        if (
          !(await save({
            ...context.state,
            activeSession: null,
            cardHistory: [
              ...(context.state.cardHistory ||
                (context.state.lastSession ? [context.state.lastSession] : [])),
              {
                started: completed.started,
                ended: completed.ended,
                index: completed.index,
                totals: completed.totals,
                byDay: completed.byDay,
              },
            ],
            lastSession: completed,
          }))
        )
          return;
        context.session = null;
        if (isCurrent()) go("result");
      }
      if (!card) return showResult();
      const { revealed } = session;
      const ratingButtons = '<div class="row card-ratings"><button data-subject-rating="0">← 覚えていない</button><button data-subject-rating="1">微妙</button><button class="primary" data-subject-rating="2">覚えた →</button></div>';
      app.innerHTML = `<div class="learning card-learning"><div class="study-header"><a class="detail-back" href="#hub/home" aria-label="中断してホームへ">‹ 戻る</a><h1>カード学習</h1><button type="button" id="subject-pause">${session.paused ? "再開" : "一時停止"}</button></div>
        <p class="study-position" style="--completed:${(100 * session.index) / session.queue.length}%">${subject.decks[card.deck]} · ${session.index + 1} / ${session.queue.length} 問 · 残り ${session.queue.length - session.index - 1} 問 · ${levelLabel(mastery.get(keyOf(card)))}</p>
        <section class="swipe-card learning-card" aria-label="学習カード">
          <div class="card-question"><p class="prompt">${esc(card.question)}</p></div>
        <div class="card-answer" aria-live="polite" ${revealed ? "" : "hidden"}><p>${revealed ? esc(card.answer) : ""}</p></div>

        </section><reading-pages hidden></reading-pages>
        ${revealed ? ratingButtons : '<button id="subject-flip" class="primary">カードをめくる</button>'}
        <div class="row subject-card-actions"><button id="subject-finish" type="button">学習を終える</button></div></div>`;
      find("#subject-pause").onclick = async () => {
        const changed = { ...session, paused: !session.paused };
        if (await save({ ...context.state, activeSession: changed })) {
          context.session = changed;
          if (isCurrent()) void render(id, screen);
        }
      };
      find("#subject-finish").onclick = () => {
        if (context.busy) return;
        showResult();
      };
      if (session.paused) {
        app
          .querySelectorAll("#subject-flip, [data-subject-rating]")
          .forEach((b) => (b.disabled = true));
        return;
      }
      if (!revealed) {
        const reveal = async () => {
          if (!isCurrent() || context.session.revealed || context.busy) return;
          const changed = { ...session, revealed: true };
          if (!(await save({ ...context.state, activeSession: changed })))
            return;
          context.session = changed;
          if (!isCurrent()) return;
          session = changed;
          const flip = find("#subject-flip");
          const focusRating = document.activeElement === flip;
          showCardAnswer(find(".swipe-card"), card.answer);
          flip.outerHTML = ratingButtons;
          bindRatings();
          if (focusRating) find('[data-subject-rating="2"]').focus({ preventScroll: true });
        };
        find("#subject-flip").onclick = reveal;
        bindCardTap(find(".swipe-card"), reveal);
      }
      async function rate(rating) {
        if (!isCurrent() || !session.revealed || context.busy) return;
        const buttons = app.querySelectorAll("[data-subject-rating]");
        buttons.forEach((button) => {
          button.disabled = true;
        });
        const ratings = { ...context.state.ratings, [keyOf(card)]: rating };
        const next = { ...context.state, ratings };
        if (!isHistory) {
          const id = keyOf(card);
          next.cardCounts = { ...next.cardCounts, [id]: tally(mastery.get(id), rating === 2) };
        }
        if (isHistory)
          next.attempts = [
            ...(next.attempts ?? []),
            {
              id: crypto.randomUUID(),
              number: card.number,
              rating,
              at: Date.now(),
            },
          ];
        const updated = {
          ...session,
          index: session.index + 1,
          revealed: false,
          totals: [...session.totals],
        };
        const dates = session.byDay || {
          [day(session.started)]: session.index,
        };
        updated.byDay = { ...dates, [day()]: (dates[day()] || 0) + 1 };
        updated.totals[rating]++;
        next.activeSession = updated;
        if (await save(next)) {
          context.session = updated;
          if (location.hash === hash) {
            void render(id, screen);
            find("#subject-flip")?.focus({ preventScroll: true });
          }
        } else
          buttons.forEach((button) => {
            button.disabled = false;
          });
      }
      function bindRatings() {
        for (const button of app.querySelectorAll("[data-subject-rating]"))
          button.onclick = () => void rate(Number(button.dataset.subjectRating));
      }
      bindRatings();
      bindCardSwipe(find(".swipe-card"), () => session.revealed && !context.busy, rate);
      return;
    }

    const learned = queue.filter(
      (card) => state.ratings[keyOf(card)] === 2,
    ).length;
    const mastered = queue.filter(card => level(mastery.get(keyOf(card))) === maxLevel).length;
    const goal = isHistory ? historySettings(state).goal : 0;
    const today = isHistory
      ? (state.attempts ?? []).filter((entry) => day(entry.at) === day()).length
      : 0;
    app.innerHTML =
      heading +
      `<section class="card subject-home">
      ${subject.detail ? `<p>${subject.detail}</p>` : ""}
      ${isHistory ? `<h2>今日の学習</h2><p>${today} / ${goal} 問</p><progress aria-label="今日の学習" value="${today}" max="${goal}"></progress>` : ""}
      ${
        id === "ja"
          ? `<label>学習範囲<select id="subject-deck"><option value="all">すべて</option>${Object.entries(
              subject.decks,
            )
              .map(
                ([value, label]) =>
                  `<option value="${value}">${label}</option>`,
              )
              .join("")}</select></label>`
          : ""
      }
      <p>習得済み（Lv.5） ${mastered} / ${queue.length}枚</p><small>前回の自己評価</small><p>${queue.length}枚 · 覚えた ${learned}枚</p>
      <div class="subject-home-actions">
      ${
        context.session
          ? `<a class="button primary" href="${base}/learn">途中の学習を再開</a>`
          : queue.length
            ? `<button id="subject-start" type="button" ${context.busy ? "disabled" : ""} class="primary">カード学習を開始</button>`
            : ""
      }
      <a class="button ${state.cards.length || context.session ? "quiet-action" : "primary"}" href="${base}/data">JSONを取り込む</a>
      ${isHistory && state.cards.length ? `<a class="button quiet-action" href="${base}/setup">範囲・出題設定</a>` : ""}
      </div>
    </section>`;
    const deck = find("#subject-deck");
    if (deck) {
      deck.value = context.deck;
      deck.onchange = async () => {
        const value = deck.value;
        if (await save({ ...context.state, selectedDeck: value })) {
          context.deck = value;
          if (isCurrent()) void render(id);
        }
      };
    }
    const startButton = find("#subject-start");
    if (startButton) startButton.onclick = start;
  }

  return {
    render,
    invalidate: (id) => contexts.delete(id),
    saving: () => [...contexts.values()].some(({ busy }) => busy),
  };
}

function downloadTemplate(id) {
  const card = { number: 1, question: "問題を入力", answer: "答えを入力" };
  if (id === "ja") card.deck = "modern";
  if (id === "history") card.category = "event";
  const template = {
    format: "subject-cards",
    version: 1,
    subject: id,
    cards: [card],
  };
  downloadJSON(`${id}-cards.json`, template);
}

function downloadJSON(filename, data) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
