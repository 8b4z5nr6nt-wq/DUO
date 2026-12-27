import { tenDate, untilTenReset } from "./translation-history.js";
import { createTen, tenShortcut } from "./translation-ui.js";
import { login, runSync, syncView } from "./account-sync.js";
import { scenes, studyBackgrounds, nextBoundary, updateScene } from "./scenery.js";
import panorama from "./assets/panorama.svg?raw";
import lakeside from "./assets/lakeside.svg?raw";
import ridge from "./assets/ridge.svg?raw";
import { illustration } from "./illustrations.js";
import { createCatalog, readingDetail, readingTitle } from "./catalog.js";
import { icon } from "./interface-icons.js";
import { dailyGoal, day, identity } from "./core.js";
import {
  courses,
  routeFor,
  courseItems,
  kindsFor,
  itemId,
  question,
  answer,
  testKinds,
  checkTest,
  seedCalendar,
  upcoming,
  remainingDays,
  rating,
  readiness,
  historyRows,
} from "./library-model.js";
import { librarySnapshot, commitLibrary } from "./storage.js";
import { baseState, importPlan, exportLibrary } from "./library-transfer.js";
import { prepareImport } from "./materials.js";
import { ring, weekActivity, weekBars } from "./study-overview.js";

const keys = ["library", ...Object.values(courses).map((c) => c.key)];
const sections = {
  home: "ホーム",
  ten: "今日の10問",
  tenlog: "今日の10問の履歴",
  catalog: "一覧",
  read: "詳細",
  manage: "登録教材の管理",
  backup: "バックアップと復元",
  sync: "アカウント同期",
  study: "学習",
  history: "履歴",
  data: "データ",
  settings: "設定",
  calendar: "学習予定",
  test: "テスト詳細",
  testedit: "テストの編集",
  transfer: "読み込み・復元",
  item: "教材の編集",
  entry: "学習記録",
  records: "学習履歴一覧",
};
const modes = {
  card: "カード",
  text: "タイピング",
  choice: "4択",
  scribble: "スクリブル",
  handwriting: "手書き",
};
const esc = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const link = (url, label, extra = "", symbol = "") =>
  `<a class="ws-row" href="${esc(url)}"><strong>${symbol ? `<b class="course-symbol" aria-hidden="true">${illustration(symbol) || icon(symbol)}</b>` : ""}${esc(label)}</strong><span>${esc(extra)}</span><i aria-hidden="true">›</i></a>`;
const primary = (url, label) =>
  `<a class="button primary ws-primary" href="${esc(url)}">${esc(label)} <i aria-hidden="true">→</i></a>`;
function back(url, label) {
  const parent = history.state?.workspaceParent;
  const key =
    typeof parent === "string" &&
    /^#hub\/[a-z]+(?:\/[a-zA-Z0-9:_%-]+)*$/.test(parent)
      ? parent.split("/")[1]
      : null;
  const actual = key && Object.hasOwn(sections, key);
  return `<a class="detail-back" ${actual ? "data-history-back" : ""} href="${esc(actual ? parent : url)}">‹ ${esc(actual ? sections[key] : label)}</a>`;
}
const opts = (entries, value) =>
  entries
    .map(
      ([id, name]) =>
        `<option value="${esc(id)}" ${value === id ? "selected" : ""}>${esc(name)}</option>`,
    )
    .join("");
const subjectOptions = Object.entries(courses).map(([k, c]) => [k, c.name]);
const stateOf = (snapshot, id) => snapshot[courses[id].key] || baseState(id);
const href = (page, ...parts) =>
  "#hub/" + [page, ...parts.map(encodeURIComponent)].join("/");
const formatDate = (ms) =>
  new Date(ms).toLocaleDateString("ja-JP", {
    month: "short",
    day: "numeric",
    weekday: "short",
  });
function download(value) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(value)], { type: "application/json" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = "duo-all-" + day() + ".json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function active(state) {
  return state.activeStudy || state.activeSession;
}
function courseButtons(selected, all = true) {
  return `<div class="ws-chips" role="group" aria-label="教科">${[...(all ? [["all", "全教科"]] : []), ...subjectOptions].map(([id, name]) => `<button type="button" data-course="${id}" aria-pressed="${selected === id}">${name}</button>`).join("")}</div>`;
}
function testRoute(t) {
  return routeFor(
    t.course,
    "test-range/" +
      [t.kind, t.from, t.to].join(":") +
      "/" +
      encodeURIComponent(t.id),
  );
}
function metric(t, snapshot, type) {
  const name = testKinds[type];
  if (!t)
    return `<a class="ws-test" href="${href("calendar")}"><h3>${name}</h3>${ring(0, "—", name + "未登録")}<strong>予定未登録</strong><small>日付を登録</small></a>`;
  const r = readiness(t, stateOf(snapshot, t.course)),
    n = remainingDays(t.date);
  return `<a class="ws-test" href="${href("test", t.id)}"><h3>${name}</h3>${ring(r.percent ?? 0, r.percent === null ? "—" : r.percent + "%", name + "の習得率")}<strong>${esc(t.title)}</strong><small>${t.date.slice(5).replace("-", "/")} · ${n === 0 ? "今日" : "あと" + n + "日"}${r.percent === null ? " · 未計測" : ""}</small></a>`;
}
export function applyDisplay(settings) {
  document.documentElement.dataset.fontSize = settings?.fontSize || "standard";
  document.documentElement.dataset.motion = settings?.motion || "system";
  document.documentElement.dataset.scene = settings?.scene || "auto";
  document.documentElement.dataset.studyBackground = settings?.studyBackground || "scene";
  updateScene();
}
export function createWorkspace(app, notify, versionCard) {
  app.addEventListener("click", (event) => {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    const link = event.target.closest("a[href]");
    if (!link || !location.hash.startsWith("#hub/")) return;
    if (link.hasAttribute("data-history-back")) {
      event.preventDefault();
      history.back();
      return;
    }
    if (
      !/^#hub\/(ten|tenlog|calendar|records|entry|item|read|test|testedit|transfer|manage|backup|sync|settings)(?:\/|$)/.test(
        link.hash,
      ) ||
      link.hash === location.hash
    )
      return;
    event.preventDefault();
    const oldURL = location.href;
    const hideAnswer = Boolean(app.querySelector("#conceal, #read-toggle")?.getAttribute("aria-pressed") === "true");
    history.pushState({ workspaceParent: location.hash, hideAnswer }, "", link.hash);
    window.dispatchEvent(
      new HashChangeEvent("hashchange", { oldURL, newURL: location.href }),
    );
  });
  const showTen = createTen(app, notify);
  const catalog = createCatalog(notify);
  let homeQuery;
  let serial = 0;
  const filters = {
    history: "all",
    period: "all",
    data: "all",
    query: "",
    page: 0,
  };
  let meta,
    pending = false;
  document.body.insertAdjacentHTML("afterbegin",
    `<div class="panorama landscape" aria-hidden="true">
      <div class="sky-lights"></div>${ridge}${panorama}${lakeside}
      <svg class="noon sailboat" viewBox="0 0 60 60" focusable="false">
        <path fill="#fffef3" d="M34 1v40H8zM38 10v31h16z"/>
        <path fill="#e55229" d="M2 44h56l-10 11H12z"/>
      </svg>
    </div>`);
  let lastDay = day(),
    lastTen = tenDate(),
    timer;
  const root = () => location.hash.startsWith("#hub/") || !location.hash;
  function refreshDate() {
    clearTimeout(timer);
    const now = new Date(),
      next = new Date(now);
    updateScene(now);
    next.setHours(nextBoundary(now), 0, 0, 0);
    if (
      day(now) !== lastDay &&
      root() &&
      ["home", "history", "calendar", "test"].includes(
        location.hash.split("/")[1] || "home",
      )
    )
      void render();
    const currentTen = tenDate(now.getTime());
    if (lastTen !== currentTen && root()) {
      if ((!location.hash || location.hash === "#hub/home") && meta) {
        const launch = app.querySelector(".ten-launch");
        if (launch) launch.outerHTML = tenShortcut(meta);
      } else if (/^#hub\/ten(log)?(\/|$)/.test(location.hash)) {
        app.scrollTop = 0;
        void render();
      }
    }
    lastTen = currentTen;
    lastDay = day(now);
    timer = setTimeout(refreshDate, Math.min(next - now + 25, untilTenReset(now.getTime())));
  }
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) refreshDate();
  });
  window.addEventListener("pageshow", refreshDate);
  refreshDate();
  window.addEventListener("sync-status", () => {
    if (location.hash === "#hub/sync") void render();
  });
  async function render() {
    const token = ++serial,
      hash = location.hash;
    const current = () =>
      token === serial && location.hash === hash && root() && app.isConnected;
    const [, raw = "home", ...encoded] = hash.split("/");
    const page = Object.hasOwn(sections, raw) ? raw : "home";
    let args;
    try {
      args = encoded.map(decodeURIComponent);
    } catch {
      args = [];
    }
    const get = (sel) => app.querySelector(sel);
    app.setAttribute("aria-busy", "true");
    try {
      const subjectKey = Object.hasOwn(courses, args[0])
        ? courses[args[0]].key
        : null;
      const requested = ["ten", "tenlog"].includes(page)
        ? ["library", courses.en.key]
        : ["settings", "sync", "calendar", "testedit"].includes(page)
          ? ["library"]
          : ["entry", "item", "read", "catalog"].includes(page) && subjectKey
            ? ["library", subjectKey]
            : keys;
      const values = await librarySnapshot(requested);
      if (!current()) return;
      meta = values.library || {
        goal: dailyGoal,
        tests: seedCalendar(),
        seeded: true,
      };
      if (!values.library) {
        try {
          await commitLibrary(values, { library: meta });
        } catch {
          /* Another tab can initialize the catalog concurrently. */
        }
        const saved = await librarySnapshot(["library"]);
        if (!current()) return;
        if (saved.library) {
          values.library = saved.library;
          meta = saved.library;
        }
      }
      applyDisplay(meta);
      app.removeAttribute("aria-busy");
      const lead = (title = sections[page], trail = "") =>
        `<div class="ws-heading">${trail}<h1 tabindex="-1">${esc(title)}</h1></div>`;
      const html = (body) => {
        app.innerHTML = `<div class="workspace ws-${page}">${body}</div>`;
      };
      const save = async (changes, done) => {
        if (pending || !current()) return;
        pending = true;
        app.setAttribute("aria-busy", "true");
        try {
          await commitLibrary(
            values,
            changes.library
              ? { ...changes, library: { ...changes.library, seeded: false } }
              : changes,
          );
          if (current()) {
            notify("保存しました。", "success");
            done ? done() : await render();
          }
        } catch (e) {
          if (current())
            notify(
              e.name === "QuotaExceededError"
                ? "空き容量が不足しています。バックアップを保存してから、空き容量を確認してください。"
                : e.message,
            );
        } finally {
          pending = false;
          if (current()) app.removeAttribute("aria-busy");
        }
      };
      const allHistory = () => historyRows(values);
      const next = (t) => upcoming(meta.tests, t);
      const rows = (title, body) =>
        `<section class="ws-section"><h2>${title}</h2>${body}</section>`;
      const syncLink = link(href("sync"), "アカウント同期", "GitHubで端末をつなぐ", "sync");
      if (page === "ten" || page === "tenlog") {
        showTen({
          page, date: args[0], values, meta, html, lead, esc, back, current, render,
        });
      } else if (page === "home") {
        const log = allHistory(),
          withItems = subjectOptions
            .map(([id]) => id)
            .filter((id) => courseItems(stateOf(values, id)).length);
        const running = log.find(
          (r) =>
            r.running &&
            active(stateOf(values, r.course)) &&
            (stateOf(values, r.course).activeStudy?.sessionId === r.id ||
              String(stateOf(values, r.course).activeSession?.started) ===
                r.id),
        );
        const id =
          running?.course ||
          log.find((r) => withItems.includes(r.course))?.course ||
          withItems[0];
        const todayDate = day();
        let today = 0;
        for (const [cid] of subjectOptions) {
          const st = stateOf(values, cid);
          if (st.items)
            for (const s of st.sessions)
              for (const a of s.attempts)
                today += Number(day(a.at) === todayDate);
          else if (st.attempts)
            today += st.attempts.filter((a) => day(a.at) === todayDate).length;
          else
            for (const r of log.filter((r) => r.course === cid))
              today += r.byDay
                ? r.byDay[todayDate] || 0
                : day(r.at) === todayDate
                  ? r.count
                  : 0;
        }
        const ready = subjectOptions
          .map(([cid]) => {
            const st = stateOf(values, cid);
            return [
              cid,
              courseItems(st).filter(
                (i) =>
                  (i.kind
                    ? ["en-ja", "ja-en"].some((d) => {
                        const r = st.records?.[identity(i) + ":" + d];
                        return r && (r.rating < 2 || r.due <= Date.now());
                      })
                    : (rating(st, i) ?? 2) < 2),
              ).length,
            ];
          })
          .filter(([, n]) => n);
        const t = [next("weekly"), next("proficiency"), next("regular")]
          .filter(Boolean)
          .sort((a, b) => a.date.localeCompare(b.date))[0];
        const progress = Math.min(100, Math.round(100 * today / meta.goal));
        const dateLabel = new Intl.DateTimeFormat("ja-JP", {
          month: "long", day: "numeric", weekday: "short",
        }).format(new Date());
        const subjects = subjectOptions.map(([cid, name]) =>
          `<a href="${href("catalog", cid)}">${illustration(cid)}<strong>${esc(name)}</strong><small>${courseItems(stateOf(values, cid)).length}問</small></a>`
        ).join("");
        html(`
          <div class="ws-heading"><h1>ホーム</h1><time datetime="${todayDate}">${dateLabel}</time></div>
          <div class="goal-pair"><section class="ws-today">
            <h2>今日の目標</h2>
            <div class="ws-total">${today}<small> / ${meta.goal} 問</small></div>
            <div class="daily-meter"><progress aria-label="今日の目標達成率" value="${progress}" max="100"></progress>${progress}%</div>
            <p>${today >= meta.goal ? "今日の目標を達成しました" : id ? `目標まであと ${meta.goal - today} 問` : "教材を追加して始めましょう"}</p>
          </section>
          ${tenShortcut(meta)}</div>
          <div class="home-actions">
            ${primary(id ? routeFor(id, running ? "resume" : "quick") : href("transfer"), running ? courses[id].name + "の続きを再開" : id ? courses[id].name + (log.length ? "を前回の設定で学習" : "の学習を開始") : "教材を読み込む")}
            ${id ? link(href("study"), "新しく学習", "教科・範囲を選ぶ", "book") : ""}
          </div>
          <section class="bookshelf">
            <h2>教科別の教材</h2>
            <form class="home-search" role="search">
              ${icon("search")}
              <input type="search" aria-label="全教科を検索" placeholder="全教科を検索" enterkeyhint="search">
              <button type="submit">検索</button>
            </form>
            <div class="subject-books">${subjects}</div>
          </section>
          <div class="home-agenda">
            ${ready.length ? rows("復習", ready.map(([cid, n]) => link(routeFor(cid, "review"), courses[cid].name, n + "問", "review")).join("")) : ""}
            ${rows("学習予定", (t ? link(href("test", t.id), t.title, t.date) : "") + link(href("calendar"), "予定表を開く", "", "calendar"))}
          </div>`);
        get(".home-search").onsubmit = (event) => {
          event.preventDefault();
          homeQuery = get(".home-search input").value.trim();
          location.hash = href("catalog");
        };
      } else if (page === "study") {
        html(
          lead() +
            rows(
              "教科を選ぶ",
              subjectOptions
                .map(([id, name]) =>
                  link(
                    routeFor(id, id === "ja" ? "" : "setup").replace(/\/$/, ""),
                    name,
                    courseItems(stateOf(values, id)).length + "問",
                    id,
                  ),
                )
                .join(""),
            ) +
            rows(
              "短い練習",
              link(href("ten"), "今日の10問", "英文和訳・4択", "book") +
              link("#daily", "英語・単語の復習10問") +
                link("#review", "英語の復習") +
                link("#subject/geography/review", "地理の復習"),
            ),
        );
      } else if (page === "history") {
        const log = allHistory();
        const week = weekActivity([]);
        const dates = new Map(week.map((d) => [d.date, d]));
        const count = (date, n) => {
          const d = dates.get(date);
          if (d) d.count += n;
        };
        for (const [cid] of subjectOptions) {
          const st = stateOf(values, cid);
          if (st.items) {
            for (const session of st.sessions)
              for (const a of session.attempts) count(day(a.at), 1);
          } else if (st.attempts) {
            for (const a of st.attempts) count(day(a.at), 1);
          } else
            for (const row of log.filter((r) => r.course === cid)) {
              if (row.byDay)
                for (const [date, n] of Object.entries(row.byDay))
                  count(date, n);
              else count(day(row.at), row.count);
            }
        }
        html(
          lead() +
            `<section class="ws-section"><h2>次のテストの習得率</h2><div class="ws-test-pair">${metric(next("weekly"), values, "weekly")}${metric(next("proficiency"), values, "proficiency")}</div></section>` +
            link(href("calendar"), "予定を管理", "", "calendar") +
            rows("直近7日の回答数", weekBars(week)) +
            link(href("records"), "学習履歴一覧", log.length + "件", "list") +
            link(href("tenlog"), "今日の10問の履歴", Object.keys(meta.translations || {}).length + "日分", "book"),
        );
      } else if (page === "records") {
        const log = allHistory();
        html(
          lead("学習履歴一覧", back(href("history"), "履歴")) +
            rows(
              "学習記録",
              courseButtons(filters.history) +
                `<label>期間<select id="period">${opts(
                  [
                    ["all", "すべて"],
                    ["7", "直近7日"],
                    ["30", "直近30日"],
                  ],
                  filters.period,
                )}</select></label><div id="sessions"></div>`,
            ),
        );
        function list() {
          const cutoff = new Date();
          cutoff.setHours(0, 0, 0, 0);
          cutoff.setDate(cutoff.getDate() - Number(filters.period) + 1);
          const records = log.filter(
            (r) =>
              (filters.history === "all" || r.course === filters.history) &&
              (filters.period === "all" || r.at >= cutoff),
          );
          get("#sessions").innerHTML =
            records
              .slice(0, 100 + filters.historyMore)
              .map((r) =>
                link(
                  href("entry", r.course, r.id),
                  formatDate(r.at) + "　" + courses[r.course].name,
                  `${modes[r.mode] || "学習"} · ${r.count}回答${r.running ? " · 途中" : ""}`,
                ),
              )
              .join("") ||
            '<p class="ws-empty">この期間の学習記録はまだありません。</p>';
          if (records.length > 100 + filters.historyMore) {
            get("#sessions").insertAdjacentHTML(
              "beforeend",
              '<button id="more">さらに表示</button>',
            );
            get("#more").onclick = () => {
              filters.historyMore += 100;
              list();
            };
          }
        }
        filters.historyMore ??= 0;
        list();
        get("#period").onchange = (e) => {
          filters.period = e.target.value;
          filters.historyMore = 0;
          list();
        };
        bindCourses("history", list);
      } else if (page === "entry") {
        const [cid, id] = args,
          r = allHistory().find((r) => r.course === cid && r.id === id);
        const session =
          r && stateOf(values, cid).sessions?.find((s) => s.id === id);
        html(
          lead("学習記録", back(href("records"), "学習履歴一覧")) +
            (r
              ? rows(
                  courses[cid].name,
                  `<p>${formatDate(r.at)} · ${modes[r.mode] || "学習"}</p><dl class="ws-dl"><dt>回答数</dt><dd>${r.count} 回</dd><dt>${session ? "学習時間" : "セッション時間"}</dt><dd>${r.seconds == null ? "未記録" : Math.round(r.seconds) + " 秒"}</dd><dt>正答率</dt><dd>${r.correct == null ? "自動採点なし" : r.correct + "%"}</dd></dl>` +
                    (r.totals
                      ? `<p>覚えた ${r.totals[2]}問 · 微妙 ${r.totals[1]}問 · 覚えていない ${r.totals[0]}問</p>`
                      : "") +
                    (r.running
                      ? primary(routeFor(cid, "resume"), "この学習を再開")
                      : session
                        ? link(
                            routeFor(cid, "result/" + encodeURIComponent(id)),
                            "結果・再挑戦",
                          )
                        : String(stateOf(values, cid).lastSession?.started) ===
                            id
                          ? link(routeFor(cid, "result"), "結果・再挑戦")
                          : ""),
                )
              : "<p>この記録は見つかりません。</p>"),
        );
      } else if (page === "calendar") {
        const sorted = [...meta.tests].sort((a, b) =>
          (a.date || "9999").localeCompare(b.date || "9999"),
        );
        html(
          lead("学習予定", back(href("history"), "履歴")) +
            primary(href("testedit", "new"), "テストを登録") +
            rows(
              "今後の予定",
              sorted
                .filter((t) => t.date >= day())
                .map((t) => link(href("test", t.id), t.title, t.date))
                .join("") || "<p>今後の予定は未登録です。</p>",
            ) +
            rows(
              "日付未登録",
              sorted
                .filter((t) => !t.date)
                .map((t) =>
                  link(href("test", t.id), t.title, courses[t.course].name),
                )
                .join("") || "<p>ありません。</p>",
            ) +
            `<details><summary>過去のテスト</summary>${sorted
              .filter((t) => t.date && t.date < day())
              .reverse()
              .map((t) => link(href("test", t.id), t.title, t.date))
              .join("")}</details>`,
        );
      } else if (page === "test" || page === "testedit") {
        const t = meta.tests.find((t) => t.id === args[0]);
        if (!t && args[0] !== "new") {
          html(lead() + link(href("calendar"), "予定表に戻る"));
          return;
        }
        if (page === "test" && t) {
          const r = readiness(t, stateOf(values, t.course));
          html(
            lead(t.title, back(href("calendar"), "予定表")) +
              `<div class="ws-today"><div><h2>${courses[t.course].name} · ${testKinds[t.type]}</h2><p>${t.date || "日付未登録"} · 番号 ${t.from}〜${t.to}</p><strong>習得率 ${r.percent == null ? "未計測" : r.percent + "%"}</strong></div>${ring(r.percent || 0, r.percent === null ? "—" : r.percent + "%", "範囲の習得率")}</div>
          ${primary(testRoute(t), "この範囲を学習")}${link(href("testedit", t.id), "予定を編集")}
          ${rows("範囲の内訳", `<p>${r.counts.slice(1).map((n, i) => `Lv.${i+1}　${n}問`).join(" · ")}</p><p>未学習 ${r.items.length - r.assessed}問 · 正解なし ${r.assessed - r.items.length + r.counts[0]}問 · 教材未登録 ${r.missing}問</p><details><summary>習得率の計算方法</summary><p>1回正解するごとに1段階上がり、5回で習得です。全${r.total}問の合計レベルを満点（問題数×5）で割ります。未登録・未学習の問題は0点で、回答がなければ未計測です。</p></details>`)}
          ${rows(
            "次に確認する問題",
            r.weak
              .slice(0, 30)
              .map((i) => `<p>${i.number}　${esc(question(i))}</p>`)
              .join("") || "<p>登録済みの復習対象はありません。</p>",
          )}`,
          );
        } else {
          const model = t || {
            course: "en",
            kind: "sentence",
            from: 1,
            to: 1,
            title: "",
            date: day(),
            type: "weekly",
          };
          html(
            lead(
              t ? "予定を編集" : "テストを登録",
              back(href("calendar"), "予定表"),
            ) +
              `<form class="ws-form" id="testform"><label>テスト名<input required maxlength="100" name="title" value="${esc(model.title)}"></label><div class="ws-fields"><label>種類<select name="type">${opts(Object.entries(testKinds), model.type)}</select></label><label>実施日<input type="date" name="date" value="${model.date}"></label></div><div class="ws-fields"><label>教科<select name="course">${opts(subjectOptions, model.course)}</select></label><label>教材<select name="kind">${opts(kindsFor(model.course), model.kind)}</select></label></div><div class="ws-fields"><label>開始番号<input type="number" min="1" required name="from" value="${model.from}"></label><label>終了番号<input type="number" min="1" required name="to" value="${model.to}"></label></div><button class="primary">保存</button>${t ? '<button type="button" id="remove" class="ws-danger">予定を削除</button>' : ""}</form>`,
          );
          const f = get("#testform");
          f.elements.course.onchange = () =>
            (f.elements.kind.innerHTML = opts(
              kindsFor(f.elements.course.value),
              "",
            ));
          f.onsubmit = (e) => {
            e.preventDefault();
            try {
              const v = Object.fromEntries(new FormData(f));
              const updated = checkTest({
                ...v,
                from: +v.from,
                to: +v.to,
                id: t?.id || crypto.randomUUID(),
              });
              save(
                {
                  library: {
                    ...meta,
                    tests: [
                      ...meta.tests.filter((x) => x.id !== updated.id),
                      updated,
                    ],
                  },
                },
                () => location.replace(href("test", updated.id)),
              );
            } catch (err) {
              notify(err.message);
            }
          };
          if (t)
            get("#remove").onclick = () => {
              if (
                confirm(
                  "「" +
                    t.title +
                    "」の予定を削除しますか？ 学習記録は引き続き確認できます。",
                )
              )
                save(
                  {
                    library: {
                      ...meta,
                      tests: meta.tests.filter((x) => x.id !== t.id),
                    },
                  },
                  () => location.replace(href("calendar")),
                );
            };
        }
      } else if (page === "catalog") {
        catalog.render(app, values, esc, args[0], homeQuery);
        homeQuery = undefined;
      } else if (page === "read") {
        const [cid, key] = args;
        const item = Object.hasOwn(courses, cid) && courseItems(stateOf(values, cid)).find(i => itemId(i) === key);
        html(
          lead(readingTitle(cid, item), back(href("catalog"), "一覧")) +
            (Object.hasOwn(courses, cid)
              ? readingDetail(cid, key, stateOf(values, cid), esc)
              : "<p>教材が見つかりません。</p>"),
        );
        if (item) catalog.detail(app, values, cid, item);
        const toggle = get("#read-toggle");
        if (toggle) {
          const setHidden = hidden => {
            for (const part of app.querySelectorAll("[data-solution]")) part.hidden = hidden;
            toggle.textContent = hidden ? "答えを見る" : "答えを隠す";
            toggle.setAttribute("aria-pressed", String(hidden));
          };
          setHidden(!!history.state?.hideAnswer);
          toggle.onclick = () => {
            const hideAnswer = !history.state?.hideAnswer;
            history.replaceState({ ...history.state, hideAnswer }, "");
            setHidden(hideAnswer);
          };
        }
      } else if (page === "data") {
        html(
          lead() +
            `<div class="action-menu">${link(href("transfer"), "データの読み込み", "JSON・CSVをインポート", "import")}<button id="export-all" class="ws-row"><strong><b class="course-symbol">${icon("export")}</b>データの書き出し</strong><span>全教科をJSONで保存</span><i aria-hidden="true">›</i></button>${link(href("manage"), "登録教材の管理", "検索・追加・編集・削除", "database")}${syncLink}${link(href("backup"), "バックアップと復元", "学習データを引き継ぐ", "backup")}</div>`,
        );
      } else if (page === "sync") {
        const { user, expired, busy, at, status, conflict, pending, handoff } = await syncView();
        if (!current()) return;
        const connected = user && !expired;
        const stamp = at ? new Date(at).toLocaleString("ja-JP") : "まだ同期していません";
        const action = connected
          ? '<button class="primary" id="sync-now">今すぐ同期</button>'
          : '<button class="primary" id="sync-login">GitHubでログインして同期</button>';
        html(
          lead("アカウント同期", back(href("settings"), "設定")) +
          `<section class="card sync-panel">
            <div class="sync-profile">${illustration("sync")}<div><h2>${user ? "@" + esc(user) : "端末間で学習を引き継ぐ"}</h2>
            <p>${connected ? "自動同期オン" : expired ? "再ログインが必要です" : "本人用のGitHubアカウント限定"}</p></div></div>
            ${user ? `<p>最終同期　${esc(stamp)}</p>` : "<p>PC・タブレット・スマホで同じアカウントにログインすると、各端末の学習履歴をまとめられます。</p>"}
            <div role="status" aria-live="polite">${busy ? "処理中…" : esc(status)}</div>
            ${!busy && handoff ? `<label>連携コード（本人専用）<input readonly id="sync-code" value="${esc(handoff)}"></label>
              <button id="sync-copy">連携コードをコピー</button><p>自分のDUOアプリだけに貼り付けてください。</p>` : ""}
            ${!busy && pending && !connected && !handoff ? `<form id="sync-finish"><label>Safariに連携コードが表示された場合<input name="code" type="text" autocapitalize="off" spellcheck="false" autocomplete="off" required maxlength="43" placeholder="連携コードを貼り付け"></label>
              <button class="primary">連携を完了</button></form>` : ""}
            <div class="sync-actions">${busy || handoff ? "" : connected && conflict ?
            '<button id="sync-local">この端末を優先して同期</button><button id="sync-cloud">クラウドを優先して同期</button>' : action}
            ${user && !busy ? '<button id="sync-stop">この端末で同期を解除</button>' : ""}</div>
          </section>` +
          rows("同期されるデータ",
            "<p>全教科の教材、お気に入り、回答履歴、習得度、テスト予定、設定を本人専用のCloudflareストレージに保存します。解答途中の画面はこの端末だけに残ります。</p>" +
            "<p>保存後に自動で送信し、ホームに戻ると他の端末の変更を取り込みます。オフラインでも学習できます。</p>" +
            "<p>ログインは7日間有効です。解除しても教材と記録は端末とクラウドに残ります。</p>") +
          link(href("backup"), "バックアップと復元", "同期前のデータを保存", "backup")
        );
        if (get("#sync-copy")) get("#sync-copy").onclick = async () => {
          get("#sync-code").select();
          try { await navigator.clipboard.writeText(handoff); notify("連携コードをコピーしました。","success"); }
          catch { notify("選択した連携コードをコピーしてください。"); }
        };
        if (get("#sync-finish")) get("#sync-finish").onsubmit = e => {
          e.preventDefault();
          runSync({code:e.target.elements.code.value.trim()});
        };
        if (get("#sync-login")) get("#sync-login").onclick = async (e) => {
          e.currentTarget.disabled = true;
          try { await login(); } catch {
            if(current()) {
              notify("ログインの準備ができません。ブラウザの保存設定を確認してください。");
              get("#sync-login").disabled=false;
            }
          }
        };
        if (get("#sync-now")) get("#sync-now").onclick = () => runSync();
        if (get("#sync-stop")) get("#sync-stop").onclick = () => runSync({logout:true});
        for (const preference of ["local","cloud"]) {
          const btn = get("#sync-" + preference);
          if (btn) btn.onclick = () => runSync({preference});
        }
      } else if (page === "backup") {
        html(
          lead("バックアップと復元", back(href("data"), "データ")) +
            rows(
              "全教科のバックアップ",
              '<p>教材・学習履歴・今日の10問の履歴・評価・予定・設定をまとめて保存します。</p><button id="export-all" class="primary">全教科をまとめて保存</button>',
            ) +
            link(
              href("transfer"),
              "バックアップから復元",
              "登録前に内容を確認",
              "import",
            ),
        );
      } else if (page === "manage") {
        html(
          lead("登録教材の管理", back(href("data"), "データ")) +
            `<div class="ws-tools">${primary(href("transfer"), "教材を読み込む")}${link(href("item", filters.data === "all" ? "en" : filters.data, "new"), "1問追加")}</div>` +
            rows(
              "登録教材",
              courseButtons(filters.data) +
                `<label>教材を検索<input id="lib-query" type="search" value="${esc(filters.query)}" placeholder="問題・答え・番号"></label><p id="lib-count" role="status"></p><div id="lib-list"></div><div class="ws-tools"><button id="previous">前へ</button><button id="next">次へ</button></div>`,
            ) +
            link(href("settings"), "バックアップ・設定") +
            "<details><summary>教材別のツール・従来形式の書き出し</summary>" +
            subjectOptions
              .map(([id, name]) => link(routeFor(id, "data"), name))
              .join("") +
            "</details>",
        );
        const catalog = subjectOptions.flatMap(([cid]) =>
          courseItems(stateOf(values, cid)).map((i) => ({
            cid,
            i,
            text: (i.number + " " + question(i) + " " + answer(i))
              .normalize("NFKC")
              .toLowerCase(),
          })),
        );
        function list() {
          const q = filters.query.trim().normalize("NFKC").toLowerCase();
          const found = catalog.filter(
            (x) =>
              (filters.data === "all" || x.cid === filters.data) &&
              x.text.includes(q),
          );
          const end = Math.max(0, Math.ceil(found.length / 30) - 1);
          filters.page = Math.min(filters.page, end);
          get("#lib-count").textContent = found.length
            ? `${found.length}問 · ${filters.page + 1} / ${end + 1}ページ`
            : "一致する教材がありません。";
          get("#lib-list").innerHTML = found
            .slice(filters.page * 30, filters.page * 30 + 30)
            .map(({ cid, i }) =>
              link(
                href("item", cid, itemId(i)),
                question(i),
                courses[cid].name + " " + i.number,
              ),
            )
            .join("");
          get("#previous").disabled = !filters.page;
          get("#next").disabled = filters.page >= end;
        }
        get("#lib-query").oninput = (e) => {
          filters.query = e.target.value;
          filters.page = 0;
          list();
        };
        get("#previous").onclick = () => {
          filters.page--;
          list();
        };
        get("#next").onclick = () => {
          filters.page++;
          list();
        };
        bindCourses("data", list);
        list();
      } else if (page === "item") {
        const cid = Object.hasOwn(courses, args[0]) ? args[0] : "en",
          st = stateOf(values, cid),
          item = courseItems(st).find((i) => itemId(i) === args[1]),
          fresh = args[1] === "new";
        if (!item && !fresh) {
          html(lead() + link(href("data"), "教材一覧に戻る"));
          return;
        }
        html(
          lead(fresh ? "1問追加" : "教材の編集", back(href("data"), "データ")) +
            `<form id="edit-item" class="ws-form"><label>教科<select id="edit-course" ${fresh ? "" : "disabled"}>${opts(subjectOptions, cid)}</select></label><div class="ws-fields"><label>教材<select name="kind" ${fresh ? "" : "disabled"}>${opts(kindsFor(cid), item?.kind || item?.deck)}</select></label><label>番号<input type="number" name="number" min="1" required value="${item?.number || ""}" ${fresh ? "" : "readonly"}></label></div><label>問題<textarea required name="question">${esc(item ? question(item) : "")}</textarea></label><label>答え<textarea required name="answer">${esc(item ? answer(item) : "")}</textarea></label><button class="primary">保存</button>${fresh ? "" : '<button id="delete-item" type="button" class="ws-danger">この問題を削除</button>'}</form>` +
            (item && st.items
              ? link(
                  routeFor(cid, "detail/" + item.kind + "/" + item.number),
                  "教材の詳細・関連語",
                )
              : ""),
        );
        const key = courses[cid].key,
          f = get("#edit-item");
        get("#edit-course").onchange = (e) =>
          location.replace(href("item", e.target.value, "new"));
        function blocked() {
          if (active(st)) {
            notify(
              "この教科の学習が途中です。学習結果を保存してから教材を変更してください。",
            );
            return true;
          }
          return false;
        }
        f.onsubmit = (e) => {
          e.preventDefault();
          if (blocked()) return;
          try {
            const v = f.elements,
              kind = v.kind.value,
              number = Number(v.number.value),
              q = v.question.value.trim(),
              a = v.answer.value.trim();
            if (!q || !a || !Number.isSafeInteger(number) || number < 1)
              throw Error("番号・問題・答えを確認してください。");
            let next;
            if (st.items) {
              const changed = {
                ...item,
                kind,
                number,
                section: item?.section ?? 1,
                en: q,
                ja: a,
              };
              const plan = prepareImport(
                [changed],
                st.items,
                fresh ? "add" : "update",
              );
              next = {
                ...st,
                items: [
                  ...st.items.filter((i) => itemId(i) !== itemId(changed)),
                  ...plan.items,
                ],
              };
            } else {
              const changed = {
                ...item,
                deck: kind,
                number,
                question: q,
                answer: a,
              };
              next = importPlan(
                {
                  format: "subject-cards",
                  version: 1,
                  subject: cid,
                  cards: [changed],
                },
                values,
                { mode: fresh ? "add" : "update" },
              ).changes[key];
            }
            save({ [key]: next }, () => location.replace(href("manage")));
          } catch (err) {
            notify(err.message);
          }
        };
        if (item)
          get("#delete-item").onclick = () => {
            if (blocked()) return;
            if (
              st.items &&
              item.kind === "sentence" &&
              st.items.some((i) => i.sentenceNumber === item.number)
            ) {
              notify(
                "対応する単語があります。関連付けを外してから削除してください。",
              );
              return;
            }
            if (
              !confirm(
                "この問題とその習得評価を削除しますか？ 過去の回答履歴は保持します。",
              )
            )
              return;
            const next = { ...st };
            if (st.items) {
              next.items = st.items.filter((i) => i !== item);
              next.records = { ...st.records };
              for (const d of ["en-ja", "ja-en"])
                delete next.records[itemId(item) + ":" + d];
            } else {
              next.cards = st.cards.filter((i) => i !== item);
              next.ratings = { ...st.ratings };
              delete next.ratings[itemId(item)];
              if (st.cardCounts) {
                next.cardCounts = { ...st.cardCounts };
                delete next.cardCounts[itemId(item)];
              }
            }
            save({ [key]: next }, () => location.replace(href("manage")));
          };
      } else if (page === "transfer") {
        html(
          lead("読み込み・復元", back(href("data"), "データ")) +
            `<form id="transfer" class="ws-form"><label>ファイル<input type="file" name="file" accept=".json,.txt,.csv"></label><label>または内容を貼り付け<textarea name="text"></textarea></label><div class="ws-fields"><label>形式<select name="format"><option value="json">JSON</option><option value="csv">CSV</option></select></label><label>登録方法<select name="mode"><option value="add">追加</option><option value="update">追加・更新</option></select></label></div><details><summary>教科情報がない教材の登録先</summary><label>登録先<select name="course">${opts(
              subjectOptions.filter(
                ([id]) => id === "en" || id === "geography",
              ),
              filters.data === "geography" ? "geography" : "en",
            )}</select></label></details><button class="primary">取り込み前に確認</button></form><div id="import-summary" role="status"></div>`,
        );
        const f = get("#transfer"),
          box = get("#import-summary");
        let sequence = 0;
        f.oninput = () => {
          sequence++;
          box.replaceChildren();
        };
        f.onsubmit = async (e) => {
          e.preventDefault();
          const token = ++sequence;
          box.textContent = "内容を確認中…";
          try {
            const file = f.elements.file.files[0];
            if (
              (file?.size || new Blob([f.elements.text.value]).size) >
              35 * 1024 * 1024
            )
              throw Error("35 MB以下のファイルを選んでください。");
            const text = file ? await file.text() : f.elements.text.value;
            if (!current() || token !== sequence) return;
            const csv =
              f.elements.format.value === "csv" ||
              /\.csv$/i.test(file?.name || "");
            let payload = text;
            if (!csv) {
              try {
                payload = JSON.parse(text.trim());
              } catch {
                throw Error(
                  "JSONを読み取れません。ファイルの種類と内容を確認してください。",
                );
              }
            }
            const plan = importPlan(payload, values, {
              mode: f.elements.mode.value,
              course: f.elements.course.value,
              csv,
            });
            box.innerHTML = `<h2>登録プレビュー</h2>${plan.lines.map((l) => "<p>" + esc(l) + "</p>").join("")}<button id="commit-import" class="primary">この内容を登録</button>`;
            get("#commit-import").onclick = () => {
              if (
                Object.keys(plan.changes).some(
                  (k) => values[k] && active(values[k]),
                )
              ) {
                notify("対象教科の学習を終了してから登録してください。");
                return;
              }
              save(plan.changes, () => location.replace(href("manage")));
            };
          } catch (err) {
            if (current() && token === sequence) box.textContent = err.message;
          }
        };
      } else if (page === "settings") {
        const part = args[0];
        const group = (title, body) =>
          html(lead(title, back(href("settings"), "設定")) + body);
        if (part === "display") {
          group(
            "表示と操作",
            `<div class="ws-form">
            <label>時間帯の風景<select id="ws-scene">${opts(scenes, meta.scene || "auto")}</select></label>
            <p class="muted">自動では端末の時刻に合わせて、5時に朝、11時に昼、16時に夕方、19時に夜へ切り替わります。</p>
            <label>学習中の背景<select id="ws-study-background">${opts(studyBackgrounds, meta.studyBackground || "scene")}</select></label>
            <p class="muted">集中モードでは、解答中と答え合わせ中に風景を隠し、時間帯の配色だけを残します。</p>
            <label>文字サイズ<select id="ws-font">${opts(
              [
                ["standard", "標準"],
                ["large", "大きめ"],
              ],
              meta.fontSize || "standard",
            )}</select></label><label>アニメーション<select id="ws-motion">${opts(
              [
                ["system", "端末に合わせる"],
                ["reduce", "動きを減らす"],
              ],
              meta.motion || "system",
            )}</select></label></div>`,
          );
          for (const [id, key] of [
            ["#ws-scene", "scene"],
            ["#ws-study-background", "studyBackground"],
            ["#ws-font", "fontSize"],
            ["#ws-motion", "motion"],
          ])
            get(id).onchange = (e) =>
              save({ library: { ...meta, [key]: e.target.value } });
        } else if (part === "study") {
          group(
            "学習の既定値",
            rows(
              "学習目標",
              `<form id="goal" class="ws-inline"><label>全教科で1日あたりの回答数<input name="goal" type="number" min="1" max="1000" required value="${meta.goal}"></label><button>保存</button></form>`,
            ) +
              rows(
                "教科の設定",
                subjectOptions
                  .filter(([id]) => id !== "ja")
                  .map(([id, name]) =>
                    link(routeFor(id, "settings"), name, "学習・入力", "book"),
                  )
                  .join(""),
              ),
          );
          get("#goal").onsubmit = (e) => {
            e.preventDefault();
            save({
              library: { ...meta, goal: Number(e.target.elements.goal.value) },
            });
          };
        } else if (part === "offline") {
          group(
            "オフライン",
            rows(
              "この端末",
              `<p>${esc(document.querySelector("#connection").textContent)}</p><p>初回の読み込みが完了すると、登録済みの教材でオフライン学習ができます。</p>`,
            ),
          );
        } else if (part === "about") {
          group("アプリ情報", versionCard());
        } else {
          html(
            lead("設定", back(href("home"), "ホーム")) +
              `<div class="action-menu">${link(href("settings", "display"), "表示", "風景・集中モード・文字サイズ", "display")}${link(href("settings", "study"), "学習の既定値", "回答方法・目標", "controls")}${link(href("settings", "offline"), "オフライン", "端末の準備状況", "database")}${syncLink}${link(href("backup"), "バックアップと復元", "全教科の保存・読み込み", "backup")}${link(href("settings", "about"), "アプリ情報", "バージョン・更新", "info")}</div>`,
          );
        }
      }
      if (get("#export-all"))
        get("#export-all").onclick = async (event) => {
          const button = event.currentTarget;
          button.disabled = true;
          try {
            const all = await librarySnapshot(keys);
            download(exportLibrary(all, all.library || meta));
          } catch (error) {
            notify("バックアップを保存できませんでした。" + error.message);
          } finally {
            button.disabled = false;
          }
        };
      function bindCourses(field, update) {
        app.querySelectorAll("[data-course]").forEach(
          (b) =>
            (b.onclick = () => {
              filters[field] = b.dataset.course;
              filters.page = 0;
              filters.historyMore = 0;
              app
                .querySelectorAll("[data-course]")
                .forEach((x) =>
                  x.setAttribute("aria-pressed", String(x === b)),
                );
              update();
            }),
        );
      }
    } catch (e) {
      if (current()) {
        app.removeAttribute("aria-busy");
        app.innerHTML =
          '<h1>データを開けませんでした</h1><p>ほかの画面を閉じ、空き容量を確認してください。</p><button id="retry-open">再読み込み</button>';
        get("#retry-open").onclick = render;
        notify(e.message);
      }
    }
  }
  return { render };
}
