import { positionScale, followRows } from "./position-scale.js";
import {
  level,
  levelLabel,
  masteryDetail,
  masteryIndex,
  maxLevel,
} from "./mastery.js";
import { illustration } from "./illustrations.js";
import { icon } from "./interface-icons.js";
import {
  courses,
  courseItems,
  itemId,
  question,
  answer,
  routeFor,
} from "./library-model.js";
import { sentenceWords, wordInSentence, wordExample } from "./study-tools.js";
import { buildCatalog, filters, findRows, rowKey } from "./catalog-model.js";
import { commitLibrary } from "./storage.js";

const itemURL = (cid, item) =>
  "#hub/read/" + cid + "/" + encodeURIComponent(itemId(item));
const pageSize = 50;
const count = (n) => n.toLocaleString("ja-JP");
const magnifier =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="10" r="6.5"/><path d="m15 15 6 6"/></svg>';
const sliders =
  '<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h4m5 0h7M4 17h9m5 0h2"/><circle cx="10.5" cy="7" r="2.5"/><circle cx="15.5" cy="17" r="2.5"/></svg>';
const star = (row) =>
  `<button type="button" class="catalog-star" data-star="${row.key}" aria-label="${readingTitle(row.cid, row.item)}のお気に入り" aria-pressed="${!!row.item.favorite}">${row.item.favorite ? "★" : "☆"}</button>`;
const initial = () => ({
  query: "",
  filter: "all",
  position: 0,
  type: "all",
  page: 0,
  scroll: 0,
  conceal: false,
  revealed: new Set(),
});

function directory(rows, recent, esc, byKey) {
  const shelves = Object.entries(courses)
    .map(([cid, { name }]) => {
      const items = rows.filter((row) => row.cid === cid);
      const done = items.filter((row) => level(row.stats) === maxLevel).length;
      const started = items.filter((row) => row.stats).length;
      return `<a class="ws-row course-tile" href="#hub/catalog/${cid}" data-course="${cid}">
    ${illustration(cid)}<div><div class="shelf-title"><strong>${name}</strong><small>${count(items.length)}件</small></div>
    ${
      items.length
        ? `<div class="shelf-meter" aria-hidden="true"><span style="width:${(100 * started) / items.length}%"></span><b style="width:${(100 * done) / items.length}%"></b></div>
    <small>学習済み ${count(started)}　習得 ${count(done)}</small>`
        : "<small>教材を追加</small>"
    }</div><i aria-hidden="true">›</i></a>`;
    })
    .join("");
  const shortcuts = [
    ["favorite", "お気に入り", "★"],
    ["weak", "苦手", icon("review")],
    ["new", "未学習", icon("book")],
    ["done", "習得済み", icon("list")],
  ]
    .map(([id, label, glyph]) => {
      const n = rows.filter(filters.find(([key]) => key === id)[2]).length;
      return `<button data-shortcut="${id}"><b aria-hidden="true">${glyph}</b>${label}<small>${count(n)}</small></button>`;
    })
    .join("");
  const history = recent
    .map((key) => byKey.get(key))
    .filter(Boolean)
    .map(
      ({ cid, item }) =>
        `<a class="recent-item" href="${itemURL(cid, item)}"><small>${courses[cid].name} · ${readingTitle(cid, item)}</small><strong>${esc(question(item))}</strong><i aria-hidden="true">›</i></a>`,
    )
    .join("");
  return `<div class="library-shelves"><section><h2>教科から探す</h2><div class="course-grid">${shelves}</div></section><div><section><h2>学習状況から探す</h2><div class="catalog-shortcuts">${shortcuts}</div></section>
 ${history ? `<section><h2>最近見た教材</h2><div class="recent-items">${history}</div></section>` : ""}</div></div>`;
}
function navigate(url, state, replace = false) {
  const oldURL = location.href;
  if (replace) history.replaceState(state, "", url);
  else history.pushState(state, "", url);
  window.dispatchEvent(
    new HashChangeEvent("hashchange", { oldURL, newURL: location.href }),
  );
}
function studyRange(matches, cid, fromHere = false) {
  const selection = matches
    .filter((row) => row.cid === cid)
    .map((row) => itemId(row.item));
  if (!selection.length || selection.length > 10000) return;
  navigate(
    routeFor(
      cid,
      ["en", "geography"].includes(cid) ? "setup" : "catalog-range",
    ),
    {
      catalogRange: selection,
      fromHere,
      returnTo: "catalog",
      catalogSource: location.hash,
    },
  );
}

// Use the same revision check as imports. Do not lose a newer attempt from a second tab.
function bindStars(root, snapshot, byKey, notify, refresh) {
  let queue = Promise.resolve();
  root.addEventListener("click", (event) => {
    const button = event.target.closest("[data-star]");
    if (!button || button.disabled) return;
    const row = byKey.get(button.dataset.star);
    if (!row) return;
    const { cid, item } = row;
    const key = courses[cid].key;
    button.disabled = true;
    queue = queue
      .then(async () => {
        const state = snapshot[key];
        const field = item.kind ? "items" : "cards";
        const favorite = !item.favorite;
        const changed = state[field].map((i) =>
          i === item ? { ...i, favorite } : i,
        );
        await commitLibrary(snapshot, {
          [key]: { ...state, [field]: changed },
        });
        state._revision = (state._revision || 0) + 1;
        item.favorite = favorite;
        if (root.isConnected)
          refresh(row, root.querySelector(`[data-star="${row.key}"]`));
      })
      .catch((err) => {
        if (root.isConnected) notify(err.message);
      })
      .finally(() => {
        button.disabled = false;
      });
  });
}

export function createCatalog(notify) {
  const views = new Map();
  let recent = [];
  let context = null;
  function render(app, snapshot, esc, requested, homeQuery) {
    const course = Object.hasOwn(courses, requested) ? requested : "all";
    if (!views.has(course) || (course === "all" && homeQuery !== undefined))
      views.set(course, { ...initial(), query: homeQuery ?? "" });
    const view = views.get(course);
    const rows = buildCatalog(snapshot, course);
    const byKey = new Map(rows.map((row) => [row.key, row]));
    const types =
      course === "ja" || course === "history"
        ? []
        : [
            ["all", "すべて"],
            [
              "sentence",
              course === "en"
                ? "例文"
                : course === "geography"
                  ? "問題"
                  : "例文・問題",
            ],
            [
              "word",
              course === "en"
                ? "単語"
                : course === "geography"
                  ? "用語"
                  : "単語・用語",
            ],
          ];
    app.innerHTML = `<div class="workspace ws-catalog">
 <div class="catalog-heading">
 <h1>${course === "all" ? "教材一覧" : `<a class="catalog-back" href="#hub/catalog" aria-label="教科一覧へ戻る">‹</a>${courses[course].name}`}</h1>
 <label class="catalog-query">${magnifier}<input type="search" id="catalog-query" aria-label="番号・英語・日本語で検索" placeholder="${course === "all" ? "全教科を検索" : "語句・番号で検索"}" value="${esc(view.query)}" enterkeyhint="search"></label>
 <button id="catalog-filter" aria-haspopup="dialog" aria-label="検索ツール">${sliders}</button>
 </div>
 <dialog class="catalog-options" aria-label="検索ツール"><form method="dialog"><h2>検索ツール</h2><button autofocus>閉じる</button></form>
 <p>スペースで区切ると、すべての語句を含む教材を探せます。語義や語源も検索できます。</p>
 <p><b>#25</b> で番号を指定、<b>#10-30</b> で範囲を指定できます。</p>
 <nav aria-label="教科別の検索ツール"><a href="#search">英語・番号検索</a><a href="#subject/geography/search">地理・番号検索</a><a href="#subject/history/search">歴史・分類検索</a></nav></dialog>
 <div class="position-scale" data-no-swipe></div>
 <div class="catalog-list" role="region" aria-label="教材一覧" tabindex="0">
 <div class="catalog-summary"><button id="catalog-return">‹ 教科一覧</button><span role="status"></span><button id="catalog-clear">クリア</button><button id="catalog-study" class="primary">この範囲を学習</button></div>
 <div class="catalog-layout">
 <div class="catalog-main"><div class="catalog-actions">
 <div id="catalog-type" role="group" aria-label="教材の種類">${types.map(([id, label]) => `<button data-type="${id}">${label}</button>`).join("")}</div>
 <select id="catalog-state" aria-label="マーク・習得状況で絞り込み"></select>
 <button id="conceal"></button></div>
 <div class="catalog-entries"></div>
 <div class="catalog-pages"><button data-page="-1">前へ</button><select aria-label="ページを選択"></select><button data-page="1">次へ</button></div>
 </div></div></div>
 <dialog class="catalog-options" id="catalog-courses"><form method="dialog"><h2>学習する教科</h2><button>閉じる</button></form><div></div></dialog>
 </div>`;
    const root = app.querySelector(".ws-catalog");
    const get = (s) => root.querySelector(s),
      list = get(".catalog-list"),
      entries = get(".catalog-entries"),
      query = get("#catalog-query"),
      pager = get(".catalog-pages"),
      updateScale = positionScale(
        get(".position-scale"),
        moveTo,
        course === "all"
          ? null
          : (index) =>
              studyRange(matches.slice(index, index + 10), course, true),
      ),
      state = get("#catalog-state"),
      study = get("#catalog-study"),
      picker = get("#catalog-courses");
    const hide = (selector, hidden) => (get(selector).hidden = hidden);
    let matches = [];
    const pin = followRows(list, ".catalog-line", (row) => {
      const index = Number(row.dataset.index);
      if (view.position === index) return;
      view.position = index;
      entries.querySelector(".located")?.classList.remove("located");
      row.classList.add("located");
      syncPosition();
    });
    function show(reset = false) {
      if (reset) {
        view.anchor = null;
        view.position = 0;
        view.page = 0;
        view.scroll = 0;
        view.revealed.clear();
      }
      const choosing =
        course === "all" &&
        !view.query.trim() &&
        view.filter === "all" &&
        view.type === "all";
      root.classList.toggle("directory", choosing);
      hide(".catalog-summary", choosing);
      hide(".catalog-actions", true);
      pager.hidden = true;
      if (choosing) {
        hide(".position-scale", true);
        entries.innerHTML = directory(rows, recent, esc, byKey);
        context = null;
        list.scrollTop = view.scroll;
        return;
      }
      const result = findRows(rows, view);
      matches = result.matches;
      const pages = Math.max(1, Math.ceil(matches.length / pageSize));
      if (view.anchor) {
        const current = matches.findIndex((row) => row.key === view.anchor);
        if (current >= 0) {
          view.position = current;
          view.page = Math.floor(current / pageSize);
        }
      }
      view.page = Math.min(view.page, pages - 1);
      context = { source: location.hash, view, matches };
      hide("#catalog-return", course !== "all");
      hide(
        "#catalog-clear",
        !(view.query || view.filter !== "all" || view.type !== "all"),
      );
      hide(".catalog-actions", !rows.length);
      hide("#catalog-type", !types.length);
      for (const button of root.querySelectorAll("[data-type]"))
        button.setAttribute("aria-pressed", button.dataset.type === view.type);
      state.replaceChildren(
        ...result.counts.map(
          ([id, label, n]) =>
            new Option(
              id === "all" ? "習得度・お気に入り" : label + " · " + count(n),
              id,
            ),
        ),
      );
      state.value = view.filter;
      get("#conceal").setAttribute("aria-pressed", view.conceal);
      get("#conceal").textContent = view.conceal ? "答えを表示" : "答えを隠す";
      get("[role=status]").textContent = count(matches.length) + "件";
      study.hidden = !matches.length;
      study.disabled = course !== "all" && matches.length > 10000;
      study.textContent = study.disabled
        ? "1万件以下に絞り込み"
        : "この範囲を学習";
      view.position = Math.min(view.position, Math.max(0, matches.length - 1));
      syncPosition();
      const pageRows = matches.slice(
        view.page * pageSize,
        (view.page + 1) * pageSize,
      );
      entries.innerHTML =
        pageRows
          .map((row, i) => {
            const { item, cid, group, stats, key } = row;
            const heading =
              pageRows[i - 1]?.groupId === row.groupId
                ? ""
                : `<h2 class="catalog-group-title"><small>${courses[cid].name}</small>${esc(group)}<button class="index-top" aria-label="絞り込みに戻る"><svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5h14M6 14l6-6 6 6M12 8v12"/></svg></button></h2>`;
            const open = !view.conceal || view.revealed.has(key);
            const title = readingTitle(cid, item).replace(/\d+$/, "");
            return (
              heading +
              `<div class="catalog-line" data-index="${view.page * pageSize + i}">
    <a class="catalog-item" href="${itemURL(cid, item)}" data-row="${key}">
     <div class="row-meta"><small>${title} ${String(item.number).padStart(3, "0")}</small><span data-grade="${level(stats)}">${levelLabel(stats)}</span>${stats?.total ? `<small class="row-accuracy">正解 ${stats.correct}/${stats.total}</small>` : ""}</div>
     <strong>${esc(question(item))}</strong><p id="solution-${i}" ${open ? "" : "hidden"}>${esc(answer(item))}</p>
    </a>${star(row)}
    ${view.conceal ? `<button class="reveal-one" data-key="${key}" aria-controls="solution-${i}" aria-expanded="${open}">${open ? "答えを隠す" : "答えを見る"}</button>` : ""}
   </div>`
            );
          })
          .join("") ||
        `<div class="catalog-empty">${icon("book")}<p>${rows.length ? "条件に合う教材がありません。" : "教材はまだ登録されていません。"}</p>${rows.length ? "<button data-reset>すべて表示</button>" : '<a class="button" href="#hub/transfer">教材を読み込む</a>'}</div>`;
      pager.hidden = pages === 1;
      const selector = pager.querySelector("select");
      selector.replaceChildren(
        ...Array.from(
          { length: pages },
          (_, i) => new Option(i + 1 + " / " + pages, String(i)),
        ),
      );
      selector.value = String(view.page);
      pager.firstElementChild.disabled = view.page === 0;
      pager.lastElementChild.disabled = view.page === pages - 1;
      list.scrollTop = view.scroll;
      pin();
      entries
        .querySelector(`[data-index="${view.position}"]`)
        ?.classList.add("located");
    }
    function reset(filter = "all") {
      Object.assign(view, initial(), { filter, conceal: view.conceal });
      query.value = "";
      show(true);
    }
    function syncPosition() {
      updateScale(
        matches.length,
        view.position,
        (i) => {
          const { cid, item } = matches[i];
          return (
            (course === "all" ? courses[cid].name + " · " : "") +
            readingTitle(cid, item)
          );
        },
        (i) => question(matches[i].item),
      );
    }
    function moveTo(index) {
      view.position = index;
      const page = Math.floor(index / pageSize);
      if (page !== view.page) {
        view.page = page;
        view.scroll = 0;
        show();
      } else syncPosition();
      entries.querySelector(".located")?.classList.remove("located");
      const target = entries.querySelector(`[data-index="${index}"]`);
      target.classList.add("located");
      if (!index) list.scrollTop = 0;
      else target.scrollIntoView({ block: "center", behavior: "instant" });
      pin();
    }
    function jump(page) {
      view.position = page * pageSize;
      view.page = page;
      view.scroll = 0;
      view.revealed.clear();
      show();
      list.focus({ preventScroll: true });
    }
    get("#catalog-filter").onclick = () => get(".catalog-options").showModal();
    get("#catalog-return").onclick = () => reset();
    get("#catalog-clear").onclick = () => reset();
    get("#conceal").onclick = () => {
      view.conceal = !view.conceal;
      view.revealed.clear();
      show();
    };
    state.onchange = () => {
      view.filter = state.value;
      show(true);
    };
    get("#catalog-type").onclick = (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      view.type = b.dataset.type;
      show(true);
    };
    query.oninput = () => {
      view.query = query.value;
      show(true);
    };
    query.onkeydown = (e) => {
      if (e.key === "Enter" && !e.isComposing) query.blur();
    };
    function rememberPosition() {
      if (!root.isConnected) return;
      view.scroll = list.scrollTop;
      root.classList.toggle(
        "below-tools",
        list.scrollTop >
          get(".catalog-summary").offsetHeight +
            get(".catalog-actions").offsetHeight,
      );
    }
    list.onscroll = rememberPosition;
    pager.querySelector("select").onchange = (e) =>
      jump(Number(e.target.value));
    pager.onclick = (e) => {
      const b = e.target.closest("button");
      if (b) jump(view.page + Number(b.dataset.page));
    };
    entries.onclick = (e) => {
      const line = e.target.closest("[data-index]");
      if (line) {
        entries.querySelector(".located")?.classList.remove("located");
        line.classList.add("located");
        view.position = Number(line.dataset.index);
        syncPosition();
      }
      const b = e.target.closest("button");
      if (!b) return;
      if (b.hasAttribute("data-reset") || b.dataset.shortcut)
        return reset(b.dataset.shortcut);
      if (b.matches(".index-top")) {
        list.scrollTop = 0;
        list.focus({ preventScroll: true });
        return;
      }
      if (!b.matches(".reveal-one")) return;
      const solution = get("#" + b.getAttribute("aria-controls"));
      solution.hidden = !solution.hidden;
      if (solution.hidden) view.revealed.delete(b.dataset.key);
      else view.revealed.add(b.dataset.key);
      b.setAttribute("aria-expanded", !solution.hidden);
      b.textContent = solution.hidden ? "答えを見る" : "答えを隠す";
    };
    study.onclick = () => {
      const ids = [...new Set(matches.map((r) => r.cid))];
      if (ids.length === 1 && matches.length <= 10000)
        return studyRange(matches, ids[0]);
      picker.querySelector("div").innerHTML = ids
        .map((id) => {
          const n = matches.filter((r) => r.cid === id).length;
          return `<button data-start="${id}" ${n > 10000 ? "disabled" : ""}>${courses[id].name} · ${count(n)}件${n > 10000 ? "（1万件まで）" : ""}</button>`;
        })
        .join("");
      picker.showModal();
    };
    picker.onclick = (e) => {
      const id = e.target.dataset.start;
      if (id) {
        picker.close();
        studyRange(matches, id);
      }
    };
    bindStars(root, snapshot, byKey, notify, (row, b) => {
      if (view.filter === "favorite") {
        show();
        return;
      }
      if (b) b.textContent = row.item.favorite ? "★" : "☆";
      b?.setAttribute("aria-pressed", row.item.favorite);
      const option = state.querySelector('[value="favorite"]');
      if (option)
        option.textContent =
          "お気に入り · " +
          count(
            findRows(rows, view).counts.find(([id]) => id === "favorite")[2],
          );
    });
    show();
    if (view.anchor) {
      const target = [...entries.querySelectorAll("[data-row]")].find(
        (a) => a.dataset.row === view.anchor,
      );
      if (target)
        target.scrollIntoView({ block: "center", behavior: "instant" });
      view.anchor = null;
      pin();
    }
  }
  function detail(app, snapshot, cid, item) {
    const key = rowKey(cid, item);
    recent = [key, ...recent.filter((id) => id !== key)].slice(0, 4);
    const root = app.querySelector(".ws-read");
    const tools = root.querySelector(".read-tools");
    tools.insertAdjacentHTML("beforeend", star({ cid, item, key }));
    bindStars(
      root,
      snapshot,
      new Map([[key, { cid, item, key }]]),
      notify,
      (row, b) => {
        b.setAttribute("aria-pressed", row.item.favorite);
        b.textContent = row.item.favorite ? "★" : "☆";
      },
    );
    if (!context || history.state?.workspaceParent !== context.source) return;
    const { matches, view } = context;
    const index = matches.findIndex((row) => row.key === key);
    if (index < 0) return;
    view.anchor = key;
    view.position = index;
    view.page = Math.floor(index / pageSize);
    root
      .querySelector(".ws-heading")
      .insertAdjacentHTML(
        "beforeend",
        `<div class="read-pager"><button aria-label="前の教材" ${index === 0 ? "disabled" : ""}>‹</button><small>${index + 1} / ${count(matches.length)}</small><button aria-label="次の教材" ${index === matches.length - 1 ? "disabled" : ""}>›</button></div>`,
      );
    const nav = root.querySelector(".read-pager");
    nav.onclick = (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      const position = index + (b === nav.firstElementChild ? -1 : 1);
      const next = matches[position];
      if (!next) return;
      view.position = position;
      view.page = Math.floor(position / pageSize);
      view.anchor = next.key;
      navigate(
        itemURL(next.cid, next.item),
        {
          ...history.state,
          hideAnswer: view.conceal || history.state.hideAnswer,
        },
        true,
      );
    };
  }
  return { render, detail };
}
export function readingTitle(cid, item) {
  if (!item) return "教材";
  const label =
    item.kind === "sentence"
      ? cid === "en"
        ? "例文"
        : "問題"
      : item.kind === "word"
        ? cid === "en"
          ? "単語"
          : "用語"
        : { modern: "現代文", classical: "古文", general: "歴史カード" }[
            item.deck
          ];
  return label + item.number;
}

export function readingDetail(cid, id, state, esc) {
  const items = courseItems(state),
    item = items.find((i) => itemId(i) === id);
  if (!item) return "<p>教材が見つかりません。</p>";
  const section = (title, body, hide = true) =>
    body
      ? `<section class="ws-section" ${hide ? "data-solution" : ""}><h2>${title}</h2>${body}</section>`
      : "";
  const siblings =
    item.kind === "sentence"
      ? sentenceWords(item, items)
      : item.kind === "word"
        ? items.filter((i) => i.kind === "sentence" && wordInSentence(item, i))
        : [];
  function linkedQuestion(other) {
    const example = item.kind === "word" ? wordExample(item, [other]) : null;
    if (!example) return esc(question(other));
    return example.parts
      .map((part) =>
        part.highlight ? `<mark>${esc(part.text)}</mark>` : esc(part.text),
      )
      .join("");
  }
  const meanings = [
    item.duoMeanings,
    item.otherMeanings,
    ...(item.aliasesJa || []),
  ].filter(Boolean);
  const origin = item.etymologyKey
    ? `<a class="origin-source" target="_blank" rel="noopener noreferrer" href="https://en.wiktionary.org/wiki/${encodeURIComponent(item.etymologyKey)}#English">Wiktionary · ${esc(item.etymologyKey)} ↗</a>`
    : "";
  return (
    `<div class="catalog-focus"><div class="read-tools"><small>${courses[cid].name}</small><button id="read-toggle"></button></div><h2>${esc(question(item))}</h2><p data-solution>${esc(answer(item))}</p></div>` +
    masteryDetail(masteryIndex(state).get(id)) +
    section(
      "語義",
      meanings.length
        ? `<p>${[...new Set(meanings)].map(esc).join("<br>")}</p>`
        : "",
    ) +
    section(
      "語源・語の成り立ち",
      item.etymology ? `<p>${esc(item.etymology)}</p>${origin}` : "",
    ) +
    section(
      "関連語",
      (item.relatedWords || [])
        .map((w) => `<p class="catalog-related">${esc(w.en)}　${esc(w.ja)}</p>`)
        .join(""),
    ) +
    section(
      "関連表現",
      (item.related || [])
        .map((word) => `<span class="catalog-token">${esc(word)}</span>`)
        .join(""),
    ) +
    section(
      item.kind === "sentence" ? "この例文に含まれる単語" : "例文",
      siblings
        .map(
          (i) =>
            `<a class="ws-row linked-material" href="${itemURL(cid, i)}"><strong>${linkedQuestion(i)}</strong><span data-solution>${esc(answer(i))}</span><i>›</i></a>`,
        )
        .join(""),
      false,
    ) +
    (item.kind
      ? `<a class="ws-row" href="${routeFor(cid, "detail/" + item.kind + "/" + item.number)}"><strong>学習記録・マーク</strong><span></span><i>›</i></a>`
      : "")
  );
}
