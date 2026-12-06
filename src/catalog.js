import {
  courses,
  courseItems,
  itemId,
  question,
  answer,
  routeFor,
} from "./library-model.js";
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
const itemType = (item) =>
  item.kind || (item.deck === "general" ? "sentence" : "word");
const extraText = (item) =>
  [
    item.related,
    item.aliasesEn,
    item.aliasesJa,
    item.sentenceForm,
    item.sentenceTranslation,
    ...(item.relatedWords || []).flatMap((w) => [w.en, w.ja]),
  ]
    .flat()
    .filter(Boolean)
    .join(" ");

export function createCatalog() {
  const view = { query: "", course: "all", type: "all", page: 0, scroll: 0 };
  return function catalog(app, snapshot, esc) {
    const items = Object.entries(courses).flatMap(([cid, course]) =>
      courseItems(snapshot[course.key]).map((item) => ({
        cid,
        item,
        terms: normalize(
          [item.number, question(item), answer(item), extraText(item)].join(
            " ",
          ),
        ),
      })),
    );
    const wordsBySentence = new Map();
    for (const { cid, item } of items) {
      if (item.kind !== "word" || !item.sentenceNumber) continue;
      const parent = cid + ":" + item.sentenceNumber;
      const words = wordsBySentence.get(parent) || [];
      if (words.length < 3) words.push(item.en);
      wordsBySentence.set(parent, words);
    }
    app.innerHTML = `<div class="workspace ws-catalog"><h1>一覧</h1>
      <label class="catalog-query"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="10" r="6.5"/><path d="m15 15 6 6"/></svg><input id="catalog-query" aria-label="番号・英語・日本語で検索" type="search" value="${esc(view.query)}" placeholder="番号・英語・日本語で検索"></label>
      <div class="catalog-filters"><select aria-label="教科で絞り込み"><option value="all">全教科</option>${Object.entries(
        courses,
      )
        .map(([id, c]) => `<option value="${id}">${c.name}</option>`)
        .join(
          "",
        )}</select><div class="catalog-types" role="group" aria-label="教材の種類">${types.map(([id, name]) => `<button type="button" data-type="${id}">${name}</button>`).join("")}</div></div>
      <div class="catalog-summary"><span role="status"></span><details><summary>教科別検索</summary><nav aria-label="教科別の検索ツール"><a href="#search">英語・セクション検索</a><a href="#subject/geography/search">地理・セクション検索</a><a href="#subject/history/search">歴史・分類検索</a></nav></details></div>
      <div class="catalog-list" aria-label="教材一覧"></div><div class="catalog-pages"><button data-page="-1">前へ</button><span></span><button data-page="1">次へ</button></div></div>`;
    const get = (s) => app.querySelector(s),
      list = get(".catalog-list"),
      pager = get(".catalog-pages");
    get("select").value = view.course;
    function show(reset = false) {
      if (reset) {
        view.page = 0;
        view.scroll = 0;
      }
      const q = normalize(view.query);
      const matches = items.filter(
        ({ cid, item, terms }) =>
          (view.course === "all" || cid === view.course) &&
          (view.type === "all" || itemType(item) === view.type) &&
          terms.includes(q),
      );
      const pages = Math.max(1, Math.ceil(matches.length / 50));
      view.page = Math.min(view.page, pages - 1);
      get("[role=status]").textContent =
        (q ? "検索結果 " : "登録教材 ") + matches.length + "件";
      for (const b of app.querySelectorAll("[data-type]"))
        b.setAttribute("aria-pressed", String(b.dataset.type === view.type));
      list.innerHTML =
        matches
          .slice(view.page * 50, view.page * 50 + 50)
          .map(
            ({ cid, item }) =>
              `<a class="catalog-item" href="${itemURL(cid, item)}"><small>${String(item.number).padStart(3, "0")}</small><div><strong>${esc(question(item))}</strong><p>${esc(answer(item))}</p>${item.kind === "sentence" ? (wordsBySentence.get(cid + ":" + item.number) || []).map((word) => `<em class="catalog-token">${esc(word)}</em>`).join("") : ""}<span>${courses[cid].name}${item.section ? " · §" + item.section : ""}</span></div><i aria-hidden="true">›</i></a>`,
          )
          .join("") ||
        (items.length
          ? "<p>一致する教材がありません。検索語か絞り込みを変更してください。</p>"
          : '<p>登録教材はまだありません。</p><a class="button" href="#hub/transfer">教材を読み込む</a>');
      pager.hidden = pages === 1;
      pager.querySelector("span").textContent = view.page + 1 + " / " + pages;
      pager.firstElementChild.disabled = view.page === 0;
      pager.lastElementChild.disabled = view.page + 1 >= pages;
      list.scrollTop = view.scroll;
    }
    show();
    list.onscroll = () => (view.scroll = list.scrollTop);
    get("input").oninput = (e) => {
      view.query = e.target.value;
      show(true);
    };
    get("select").onchange = (e) => {
      view.course = e.target.value;
      show(true);
    };
    for (const b of app.querySelectorAll("[data-type]"))
      b.onclick = () => {
        view.type = b.dataset.type;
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

export function readingDetail(cid, id, state, esc) {
  const items = courseItems(state),
    item = items.find((i) => itemId(i) === id);
  if (!item) return "<p>教材が見つかりません。</p>";
  const section = (title, body) =>
    body
      ? `<section class="ws-section"><h2>${title}</h2>${body}</section>`
      : "";
  const siblings =
    item.kind === "sentence"
      ? sentenceWords(item, items)
      : item.kind === "word"
        ? items.filter(
            (i) => i.kind === "sentence" && wordInSentence(item, i),
          )
        : [];
  const names = {
    word: "単語・用語",
    sentence: "例文・問題",
    modern: "現代文",
    classical: "古文",
    general: "歴史カード",
  };
  return (
    `<div class="catalog-focus"><small>${courses[cid].name} · ${names[item.kind || item.deck]} ${item.number}</small><h2>${esc(question(item))}</h2><p>${esc(answer(item))}</p></div>` +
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
            `<a class="ws-row" href="${itemURL(cid, i)}"><strong>${esc(question(i))}</strong><span>${esc(answer(i))}</span><i>›</i></a>`,
        )
        .join(""),
    ) +
    (item.kind
      ? `<a class="ws-row" href="${routeFor(cid, "detail/" + item.kind + "/" + item.number)}"><strong>学習記録・マーク</strong><span></span><i>›</i></a>`
      : "")
  );
}
