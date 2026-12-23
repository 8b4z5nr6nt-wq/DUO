import { level, levelLabel, masteryDetail, masteryIndex, maxLevel } from "./mastery.js";
import { illustration } from "./illustrations.js";
import {
  courses,
  courseItems,
  rating,
  itemId,
  question,
  answer,
  routeFor,
} from "./library-model.js";
import { cardCategory, historyCategories, subjects } from "./card-model.js";
import { sentenceWords, wordInSentence } from "./study-tools.js";

const normalize = (value) =>
  String(value ?? "")
    .normalize("NFKC")
    .toLocaleLowerCase("ja")
    .trim();
const itemURL = (cid, item) =>
  "#hub/read/" + cid + "/" + encodeURIComponent(itemId(item));
const types = [
  ["all", "すべて"],
  ["sentence", "例文・問題"],
  ["word", "単語・用語"],
];
const filters = [
  ["all", "すべて", () => true],
  ["favorite", "お気に入り", ({ item }) => item.favorite],
  ["weak", "苦手", ({ latest }) => latest === 0 || latest === 1],
  ["new", "未学習", ({ stats }) => !stats],
  ["zero", "正解なし", ({ stats }) => stats && !stats.correct],
  ...Array.from({length: maxLevel}, (_, i) => [
    i === maxLevel - 1 ? "done" : "level" + (i + 1),
    "Lv." + (i + 1) + (i === maxLevel - 1 ? " 習得" : ""),
    ({ stats }) => level(stats) === i + 1,
  ]),
];
const itemType = (item) =>
  item.kind || (item.deck === "general" ? "sentence" : "word");
const extraText = (item) =>
  [
    item.related,
    item.aliasesEn,
    item.aliasesJa,
    item.duoMeanings,
    item.otherMeanings,
    item.etymology,
    item.sentenceForm,
    item.sentenceTranslation,
    ...(item.relatedWords || []).flatMap((w) => [w.en, w.ja]),
  ]
    .flat()
    .filter(Boolean)
    .join(" ");

function groupName(cid, item) {
  if (cid === "history") return historyCategories[cardCategory(item)];
  if (cid === "ja") return subjects.ja.decks[item.deck];
  return item.section ? "セクション " + item.section : "セクション未指定";
}
const courseOrder = Object.keys(courses);
const groupOrder = new Intl.Collator("ja", { numeric: true });

export function createCatalog() {
  const views = new Map();
  return function catalog(app, snapshot, esc, requestedCourse, homeQuery) {
    const course = Object.hasOwn(courses, requestedCourse)
      ? requestedCourse
      : "all";
    if (!views.has(course) || (course === "all" && homeQuery !== undefined))
      views.set(course, {
        query: homeQuery ?? "",
        type: "all",
        filter: "all",
        conceal: false,
        group: "",
        page: 0,
        scroll: 0,
      });
    const view = views.get(course);
    const entries = Object.entries(courses);
    const items = entries
      .filter(([id]) => course === "all" || id === course)
      .flatMap(([cid, course]) => {
        const index = masteryIndex(snapshot[course.key]);
        return courseItems(snapshot[course.key]).map((item) => ({
          cid,
          item,
          group: groupName(cid, item),
          latest: rating(snapshot[course.key], item),
          stats: index.get(itemId(item)),
          terms: normalize(
            [item.number, question(item), answer(item), extraText(item)].join(
              " ",
            ),
          ),
        }));
      });
    const directory =
      course === "all"
        ? entries
            .map(([id, subject]) => {
              const rows = items.filter((row) => row.cid === id);
              const done = rows.filter((row) => level(row.stats) === maxLevel).length;
              return `<a class="ws-row course-tile" data-course="${id}" href="#hub/catalog/${id}">
        <div>${illustration(id)}<i aria-hidden="true">↗</i></div>
        <strong>${subject.name}</strong>
        <small>${rows.length ? `Lv.5 ${done} / ${rows.length}件` : "教材を追加"}</small>
        <progress aria-label="${subject.name}の習得状況" value="${done}" max="${rows.length || 1}"></progress>
      </a>`;
            })
            .join("")
        : "";
    const shortcuts = filters
      .filter(([id]) => id === "favorite")
      .map(
        ([id, label, test]) =>
          `<button data-shortcut="${id}"><b aria-hidden="true">★</b>${label}<small>${items.filter(test).length}件</small></button>`,
      )
      .join("");
    items.sort(
      (a, b) =>
        courseOrder.indexOf(a.cid) - courseOrder.indexOf(b.cid) ||
        groupOrder.compare(a.group, b.group) ||
        itemType(a.item).localeCompare(itemType(b.item)) ||
        a.item.number - b.item.number,
    );
    const wordsBySentence = new Map();
    for (const { cid, item } of items) {
      if (item.kind !== "word" || !item.sentenceNumber) continue;
      const parent = cid + ":" + item.sentenceNumber;
      const words = wordsBySentence.get(parent) || [];
      if (words.length < 3) words.push(item.en);
      wordsBySentence.set(parent, words);
    }
    app.innerHTML = `<div class="workspace ws-catalog"><div class="catalog-heading"><h1>${courses[course]?.name || "一覧"}</h1>
      <label class="catalog-query"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="10" r="6.5"/><path d="m15 15 6 6"/></svg><input id="catalog-query" aria-label="番号・英語・日本語で検索" type="search" value="${esc(view.query)}" placeholder="${course === "all" ? "全教科を検索" : "番号・語句で検索"}"></label></div>
      <div class="catalog-summary">${course !== "all" ? '<a class="catalog-back" href="#hub/catalog">‹ 教科一覧</a>' : '<button id="catalog-return" hidden>‹ 教科一覧</button>'}<span role="status"></span><button type="button" id="catalog-type"></button><button type="button" id="catalog-filter" aria-haspopup="dialog">絞り込み</button></div>
      <dialog class="catalog-options" aria-label="教科別検索"><form method="dialog"><h2>検索ツール</h2><button autofocus>閉じる</button></form><h2>教科別検索</h2><nav aria-label="教科別の検索ツール"><a href="#search">英語・セクション検索</a><a href="#subject/geography/search">地理・セクション検索</a><a href="#subject/history/search">歴史・分類検索</a></nav></dialog>
      <div class="catalog-list" role="region" aria-label="教材一覧" tabindex="0"><div class="catalog-actions">
        <select id="catalog-state" aria-label="マーク・習得状況で絞り込み"></select>
        <button id="conceal" type="button"></button>
      </div><label class="catalog-group-picker">表示範囲<select id="catalog-group" aria-label="セクション・分類で絞り込み"></select></label><div class="group-index" role="group" aria-label="表示範囲を選択"></div><div class="catalog-entries"></div><div class="catalog-pages"><button data-page="-1">前へ</button><span></span><button data-page="1">次へ</button></div></div></div>`;
    const get = (s) => app.querySelector(s),
      list = get(".catalog-list"),
      pager = get(".catalog-pages");
    const options = get(".catalog-options");
    get("#catalog-filter").onclick = () => options.showModal();
    const groupSelect = get("#catalog-group");
    const indexBar = get(".group-index");
    indexBar.onclick = (event) => {
      const button = event.target.closest("button");
      if (!button) return;
      groupSelect.value = button.value;
      groupSelect.onchange();
    };
    function syncGroups() {
      const groups = new Map();
      const counts = new Map();
      let total = 0;
      for (const { cid, item, group } of items) {
        if (view.type !== "all" && view.type !== itemType(item)) continue;
        total++;
        const key = cid + "/" + group;
        counts.set(key, (counts.get(key) || 0) + 1);
        groups.set(cid + "/" + group, courses[cid].name + " · " + group);
      }
      if (!groups.has(view.group)) view.group = "";
      groupSelect.replaceChildren(new Option("すべてのセクション・分類", ""));
      for (const [key, label] of groups)
        groupSelect.add(new Option(label, key));
      indexBar.innerHTML = [...groupSelect.options]
        .map(({ value, text }) => {
          const label = !value
            ? "すべて"
            : course === "all"
              ? text
              : value.split("/")[1].replace(/^セクション (\d+)$/, "§ $1");
          return `<button value="${esc(value)}" aria-label="${esc(text)}"><b>${esc(label)}</b><small>${counts.get(value) ?? total}件</small></button>`;
        })
        .join("");
      groupSelect.value = view.group;
      groupSelect.parentElement.hidden = groups.size < 2;
    }
    syncGroups();
    function show(reset = false) {
      if (reset) {
        view.page = 0;
        view.scroll = 0;
      }
      const q = normalize(view.query);
      const choosing = course === "all" && !q && view.filter === "all";
      if (course === "all") get("#catalog-return").hidden = choosing || !!q;
      get(".catalog-actions").hidden = choosing || !items.length;
      get("#conceal").setAttribute("aria-pressed", String(view.conceal));
      get("#conceal").textContent = view.conceal
        ? "全ての答えを表示"
        : "答えを隠す";
      get(".catalog-entries").classList.toggle("directory", choosing);
      groupSelect.parentElement.hidden =
        choosing || groupSelect.options.length < 3;
      indexBar.hidden = groupSelect.parentElement.hidden;
      for (const button of indexBar.children) {
        button.setAttribute(
          "aria-pressed",
          String(button.value === view.group),
        );
        if (button.value === view.group && !indexBar.hidden)
          indexBar.scrollLeft =
            button.offsetLeft - (indexBar.clientWidth - button.offsetWidth) / 2;
      }
      get("#catalog-type").hidden = choosing;
      if (choosing) {
        get("[role=status]").textContent = "教科を選択";
        get("#catalog-filter").textContent = "検索ツール";
        get(".catalog-entries").innerHTML =
          `<div class="course-grid">${directory}</div>
          <h2>マークした問題</h2><div class="catalog-shortcuts">${shortcuts}</div>`;
        pager.hidden = true;
        list.scrollTop = view.scroll;
        return;
      }
      const scope = items.filter(
        ({ cid, item, group, terms }) =>
          (view.type === "all" || itemType(item) === view.type) &&
          (!view.group || view.group === cid + "/" + group) &&
          terms.includes(q),
      );
      const stateSelect = get("#catalog-state");
      stateSelect.replaceChildren(
        ...filters.map(
          ([id, label, test]) =>
            new Option(label + " · " + scope.filter(test).length + "件", id),
        ),
      );
      stateSelect.value = view.filter;
      const matches = scope.filter(
        filters.find(([id]) => id === view.filter)[2],
      );
      const pages = Math.max(1, Math.ceil(matches.length / 50));
      view.page = Math.min(view.page, pages - 1);
      get("[role=status]").textContent =
        (q ? "検索結果 " : "登録教材 ") + matches.length + "件";
      const typeButton = get("#catalog-type");
      const typeIndex = types.findIndex(([id]) => id === view.type);
      typeButton.textContent = types[typeIndex][1] + " ⇄";
      typeButton.setAttribute(
        "aria-label",
        "教材の種類：" +
          types[typeIndex][1] +
          "。次は" +
          types[(typeIndex + 1) % types.length][1],
      );
      get("#catalog-filter").textContent = "検索ツール";
      const pageItems = matches.slice(view.page * 50, (view.page + 1) * 50);
      get(".catalog-entries").innerHTML =
        pageItems
          .map(({ cid, item, group, stats }, index) => {
            const previous = pageItems[index - 1];
            const heading =
              !previous || previous.cid !== cid || previous.group !== group
                ? `<h2 class="catalog-group-title"><small>${courses[cid].name}</small>${esc(group)}</h2>`
                : "";
            const tokens =
              item.kind === "sentence"
                ? (wordsBySentence.get(cid + ":" + item.number) || [])
                    .map(
                      (word) => `<em class="catalog-token">${esc(word)}</em>`,
                    )
                    .join("")
                : "";
            const status = levelLabel(stats);
            const grade = stats ? level(stats) : "new";
            const marks = `${item.favorite ? '<b class="fav" aria-label="お気に入り">★</b>' : ""}`;
            return (
              heading +
              `<div class="catalog-line">
              <a class="catalog-item" href="${itemURL(cid, item)}">
                <small>${String(item.number).padStart(3, "0")}</small>
                <div><div class="item-info">${marks}<span data-grade="${grade}">${status}</span></div>
                  <strong>${esc(question(item))}</strong>
                  <div id="solution-${index}" ${view.conceal ? "hidden" : ""}><p>${esc(answer(item))}</p>${tokens}</div>
                </div><i aria-hidden="true">›</i>
              </a>
              ${view.conceal ? `<button class="reveal-one" aria-expanded="false" aria-controls="solution-${index}">答えを見る</button>` : ""}
            </div>`
            );
          })
          .join("") ||
        (items.length
          ? "<p>一致する教材がありません。検索語か絞り込みを変更してください。</p><button id=catalog-clear>検索条件をクリア</button>"
          : '<p>登録教材はまだありません。</p><a class="button" href="#hub/transfer">教材を読み込む</a>');
      pager.hidden = pages === 1;
      pager.querySelector("span").textContent = view.page + 1 + " / " + pages;
      pager.firstElementChild.disabled = view.page === 0;
      pager.lastElementChild.disabled = view.page + 1 >= pages;
      list.scrollTop = view.scroll;
    }
    get("#catalog-state").onchange = (event) => {
      view.filter = event.target.value;
      show(true);
    };
    get("#conceal").onclick = () => {
      view.conceal = !view.conceal;
      show();
    };
    function resetSearch(filter = "all") {
      view.query = get("#catalog-query").value = "";
      view.group = "";
      view.type = "all";
      view.filter = filter;
      syncGroups();
      show(true);
    }
    if (course === "all") get("#catalog-return").onclick = () => resetSearch();
    get(".catalog-entries").onclick = (event) => {
      const button = event.target.closest("button");
      if (!button) return;
      if (button.matches(".reveal-one")) {
        const solution = get("#" + button.getAttribute("aria-controls"));
        solution.hidden = !solution.hidden;
        button.setAttribute("aria-expanded", String(!solution.hidden));
        button.textContent = solution.hidden ? "答えを見る" : "答えを隠す";
        return;
      }
      if (button.id === "catalog-clear" || button.dataset.shortcut) {
        resetSearch(button.dataset.shortcut);
      }
    };
    show();
    list.onscroll = () => (view.scroll = list.scrollTop);
    get("input").oninput = (e) => {
      view.query = e.target.value;
      show(true);
    };
    get("#catalog-type").onclick = () => {
      const current = types.findIndex(([id]) => id === view.type);
      view.type = types[(current + 1) % types.length][0];
      syncGroups();
      show(true);
    };
    groupSelect.onchange = () => {
      view.group = groupSelect.value;
      show(true);
    };
    for (const b of pager.querySelectorAll("button"))
      b.onclick = () => {
        view.page += Number(b.dataset.page);
        view.scroll = 0;
        show();
      };
  };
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
  const meanings = [
    item.duoMeanings,
    item.otherMeanings,
    ...(item.aliasesJa || []),
  ].filter(Boolean);
  const origin = item.etymologyKey
    ? `<a class="origin-source" target="_blank" rel="noopener noreferrer" href="https://en.wiktionary.org/wiki/${encodeURIComponent(item.etymologyKey)}#English">Wiktionary · ${esc(item.etymologyKey)} ↗</a>`
    : "";
  return (
    `<div class="catalog-focus"><div class="read-tools"><small>${courses[cid].name}${item.section ? " · セクション " + item.section : ""}</small><button id="read-toggle"></button></div><h2>${esc(question(item))}</h2><p data-solution>${esc(answer(item))}</p></div>` +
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
            `<a class="ws-row" href="${itemURL(cid, i)}"><strong>${esc(question(i))}</strong><span data-solution>${esc(answer(i))}</span><i>›</i></a>`,
        )
        .join(""),
      false,
    ) +
    (item.kind
      ? `<a class="ws-row" href="${routeFor(cid, "detail/" + item.kind + "/" + item.number)}"><strong>学習記録・マーク</strong><span></span><i>›</i></a>`
      : "")
  );
}
