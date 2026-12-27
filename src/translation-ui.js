import { questionsFor } from "./translation-questions.js";
import { recordTen, tenDate, tenLimit } from "./translation-history.js";
import { commitLibrary } from "./storage.js";
import { icon } from "./interface-icons.js";

const badge = `<svg class="ten-icon" viewBox="0 0 64 56" aria-hidden="true" fill="none" stroke-linejoin="round" stroke-linecap="round">
  <circle cx="33" cy="24" r="14" fill="#ffb749"/>
  <path stroke="#f79938" stroke-width="3" d="M33 3v2M16 8l3 3M50 8l-3 3M10 21h3M55 21h-3"/>
  <path fill="#3373d8" d="M3 23q16-3 29 6 14-9 29-6v26q-17-3-29 4Q19 46 3 49z"/>
  <path fill="#fbfdff" stroke="#70b2ff" stroke-width="2" d="M7 18q12-1 25 7 12-8 25-7v26q-12-1-25 6-13-7-25-6z"/>
  <path d="M32 25v24M14 27l11 3m-11 4 8 2M50 27l-11 3m11 4-8 2" stroke="#70a1e5" stroke-width="2.5"/>
</svg>`;
const formatDay = (date) => {
  const [year, month, d] = date.split("-");
  return year + "年" + Number(month) + "月" + Number(d) + "日";
};
const summary = (questions, answers) =>
  answers.reduce(
    (count, answer, i) =>
      count + Number(answer.choice === questions[i].correct),
    0,
  );
const steps = (questions, answers) =>
  `<div class="ten-steps" aria-hidden="true">${questions.map((q, i) => `<i class="${answers[i] ? (answers[i].choice === q.correct ? "hit" : "miss") : i === answers.length ? "here" : ""}"></i>`).join("")}</div>`;

export function tenShortcut(meta) {
  const n = meta.translations?.[tenDate()]?.length ?? 0;
  return `<a class="ten-launch" href="#hub/ten">
    ${badge}
    <div><strong>今日の10問</strong><small>英文和訳・4択</small></div>
    <div class="ten-resume"><b>${n} / 10</b><small>${n === 10 ? "結果を見る" : n ? "続きから" : "始める"}</small></div>
    <i aria-hidden="true">›</i></a>`;
}

// Quiz content comes from authored frames only. The user's dictionary can
// provide a linked headword but is never used as markup.
function marked(q, feedback = true) {
  let start = 0,
    html = "";
  for (const w of q.words) {
    html += q.english.slice(start, w.offset);
    html += feedback
      ? `<mark>${w.form}</mark>`
      : `<span class="ten-target">${w.form}</span>`;
    start = w.offset + w.form.length;
  }
  return html + q.english.slice(start);
}
// A custom English deck can use the same numbers. Only link an entry
// that also matches the expression or an inflected form in the sentence.
const tokens = (text) => text.toLowerCase().match(/[a-z]+/g) || [];
function matchesHeadword(entry, label, grammar = false) {
  if (!entry) return false;
  const terms = tokens(label);
  return tokens(entry.en).some((base) => {
    if (grammar && base.length < 3) return false;
    const stem =
      base === "submit" ? "submitt" : base === "skip" ? "skipp" : base;
    return [
      base,
      base + "s",
      base + "es",
      stem + (stem.endsWith("e") ? "d" : "ed"),
      stem.replace(/e$/, "") + "ing",
    ].some((term) => terms.includes(term));
  });
}
function explanation(q, bank, esc, choice) {
  const ref = (number, label, meaning) => {
    const word = bank.get(number);
    const link = matchesHeadword(word, label, number === q.number);
    const tag = link ? "a" : "div";
    return `<${tag} class="ten-ref"${link ? ' href="#hub/read/en/word%3A' + number + '"' : ""}><small>No.${number}</small><b lang="en">${esc(link && number !== q.number ? word.en : label)}</b><span>${meaning}</span>${link ? '<i aria-hidden="true">›</i>' : ""}</${tag}>`;
  };
  const errors =
    q.readings && choice !== q.correct
      ? q.words
          .map((word, i) => {
            const selected = q.readings[choice][i],
              right = q.readings[q.correct][i];
            return selected === right
              ? ""
              : `<p><b lang="en">${word.form}</b> <del>${selected}</del> → <strong>${right}</strong></p>`;
          })
          .join("")
      : "";
  return `<div class="ten-notes">${errors ? `<div class="ten-errors"><h3>選んだ訳との違い</h3>${errors}</div>` : ""}<h3>使ったDUO単語</h3>
    ${q.words.map((w) => ref(w.number, w.form, w.meaning)).join("")}
    ${q.related?.length ? `<h3>関連語</h3>${q.related.map((w) => ref(w.number, w.form, w.meaning)).join("")}` : ""}
    <h3>文法・表現</h3>${ref(q.number, q.grammar, q.hint)}
    </div>`;
}

const journalLink =
  '<a class="ten-history-link" href="#hub/tenlog">' +
  icon("history") +
  " 専用履歴</a>";
const top = (date, right) =>
  `<div class="ten-bar"><time datetime="${date}">${formatDay(date)}分</time>${right}</div>`;
function reviewDay(date, answers, bank, esc) {
  const qs = questionsFor(date, answers);
  const total = summary(qs, answers);
  const complete = answers.length === tenLimit;
  return `<section class="ten-box ten-result">
    ${top(date, journalLink)}
    <h2>${complete ? "10問完了" : answers.length + "問回答済み"}</h2>
    <div class="ten-score">${total}<small> / ${answers.length} 問正解</small></div>
    ${steps(qs, answers)}
    ${date === tenDate() ? (complete ? "<p>次の10問は朝6時（日本時間）に更新します。</p>" : '<a class="button primary" href="#hub/ten">続きから解く</a>') : ""}
  </section>
  <div class="ten-bar"><h2>解答を振り返る</h2>${total < answers.length ? '<label><input id="ten-mistakes" type="checkbox"> 間違いのみ</label>' : ""}</div>
  ${answers.map(({ choice }, i) => reviewQuestion(qs[i], choice, i, bank, esc)).join("")}
  <a class="button ten-home" href="#hub/home">ホームへ</a>`;
}

function reviewQuestion(q, choice, i, bank, esc, date) {
  const ok = choice === q.correct;
  return `<details class="ten-box ten-review" data-hit="${ok}">
      <summary>${date ? `<time datetime="${date}">${formatDay(date)}</time>` : ""}<span class="ten-verdict ${ok ? "hit" : "miss"}">${i + 1}　${ok ? "正解" : "不正解"}</span>
        <span class="ten-sentence" lang="en">${marked(q)}</span>
        <small>${q.words.map((w) => w.form + " #" + w.number).join("　")}</small></summary>
      ${ok ? "" : `<p class="ten-wrong">あなたの訳　${q.choices[choice]}</p>`}
      <p class="ten-right">正解　${q.choices[q.correct]}</p>
      ${explanation(q, bank, esc, choice)}
    </details>`;
}

function showJournal(app, days, bank, esc, html) {
  const dates = Object.keys(days).sort().reverse();
  if (!dates.length) {
    html(
      `<section class="ten-box ten-empty">${badge}<p>1問解くと、ここで英文と使った単語を見直せます。</p><a class="button primary" href="#hub/ten">今日の10問を始める</a></section>`,
    );
    return;
  }
  const index = [];
  const rows = dates.map((d) => {
    const entries = days[d],
      qs = questionsFor(d, entries);
    const terms = new Set();
    entries.forEach(({ choice }, i) => {
      const q = qs[i],
        words = [q.english, q.grammar],
        numbers = [q.number];
      for (const w of [...q.words, ...(q.related || [])]) {
        numbers.push(w.number);
        terms.add(w.form);
        words.push(w.meaning);
        const entry = bank.get(w.number);
        if (matchesHeadword(entry, w.form)) words.push(entry.en);
      }
      index.push({
        q,
        i,
        choice,
        d,
        numbers,
        words: words.join(" ").toLowerCase(),
      });
    });
    return `<a class="ten-box ten-day" href="#hub/tenlog/${d}"><span>${formatDay(d)}分</span>
      <strong>${summary(qs, entries)} / ${entries.length} 問正解　›</strong>${steps(qs, entries)}
      <small lang="en">${[...terms].join(" · ")}</small></a>`;
  });
  html(`<div class="ten-bar"><strong>${dates.length}日分・${index.length}問</strong><small>毎朝6時更新（日本時間）</small></div>
    <input type="search" id="ten-search" aria-label="履歴を検索" placeholder="単語・意味・文法・DUO番号で検索">
    <div id="ten-days">${rows.join("")}</div><div id="ten-matches"></div>`);
  const search = app.querySelector("#ten-search"),
    matches = app.querySelector("#ten-matches");
  search.oninput = () => {
    const term = search.value.normalize("NFKC").trim().toLowerCase();
    app.querySelector("#ten-days").hidden = !!term;
    matches.replaceChildren();
    if (!term) return;
    const num = /^(?:no\.?|#)?\s*(\d+)$/.exec(term);
    const found = index.filter((row) =>
      num ? row.numbers.includes(Number(num[1])) : row.words.includes(term),
    );
    matches.innerHTML = `<p role="status">${found.length}問が見つかりました</p><button class="button">もっと見る</button>`;
    const more = matches.querySelector("button");
    let cursor = 0;
    const append = () => {
      const items = found.slice(cursor, cursor + 25);
      more.insertAdjacentHTML(
        "beforebegin",
        items
          .map(({ q, i, choice, d }) =>
            reviewQuestion(q, choice, i, bank, esc, d),
          )
          .join(""),
      );
      cursor += items.length;
      more.hidden = cursor === found.length;
    };
    more.onclick = append;
    append();
  };
}

function prompt(qs, answers, index, feedback, bank, esc) {
  const q = qs[index],
    pick = feedback ? answers[index].choice : null;
  const good = pick === q.correct;
  return `<div class="ten-bar"><strong>第${index + 1}問 <small> / 10</small></strong>${journalLink}</div>
    ${steps(qs, answers)}
    <section class="ten-box ten-question">
      <p>下線の2語に合う訳を選んでください</p>
      <h2 lang="en" class="ten-sentence" tabindex="-1">${marked(q, feedback)}</h2>
    </section>
    <div class="ten-choices">${q.choices
      .map((line, i) => {
        const result = !feedback
          ? ""
          : q.correct === i
            ? "hit"
            : pick === i
              ? "miss"
              : "";
        return `<button data-ten-choice="${i}" class="${result}" ${feedback ? "disabled" : ""}><b>${i + 1}</b><span>${line}</span>${result ? `<strong>${result === "hit" ? "正解" : "選択"}</strong>` : ""}</button>`;
      })
      .join("")}</div>
    ${
      feedback
        ? `<div class="ten-bar"><strong class="ten-verdict ${good ? "hit" : "miss"}" role="status">${good ? "正解" : "不正解　正解は" + (q.correct + 1) + "番"}</strong>
      <button class="primary" id="ten-next">${answers.length === tenLimit ? "結果を見る" : "次の問題へ"}　→</button></div>${explanation(q, bank, esc, pick)}`
        : '<p class="ten-caption">1日10問限定・朝6時更新（日本時間）</p>'
    }`;
}

export function createTen(app, notify) {
  let feedbackKey = "";
  // Returning from a word detail should restore the explanation. A fresh
  // launch from the home screen or journal should resume at the next item.
  window.addEventListener("hashchange", () => {
    if (!/^#hub\/(ten$|read\/)/.test(location.hash)) feedbackKey = "";
  });
  document.addEventListener("keydown", (e) => {
    if (
      location.hash !== "#hub/ten" ||
      e.defaultPrevented ||
      e.repeat ||
      e.isComposing ||
      e.altKey ||
      e.ctrlKey ||
      e.metaKey ||
      document.querySelector("dialog[open]")
    )
      return;
    if (/^[1-4]$/.test(e.key)) {
      const choice = app.querySelector(
        '[data-ten-choice="' + (Number(e.key) - 1) + '"]',
      );
      if (choice && !choice.disabled) {
        e.preventDefault();
        choice.click();
      }
    }
  });
  return ({
    page,
    date: requested,
    values,
    meta,
    html,
    lead,
    esc,
    back,
    current,
    render,
  }) => {
    const days = meta.translations || {},
      today = tenDate();
    const date = page === "ten" ? today : requested;
    const answers = Object.hasOwn(days, date) ? days[date] : [];
    const bank = new Map(
      (values.current?.items || [])
        .filter((item) => item.kind === "word")
        .map((item) => [item.number, item]),
    );
    const title =
      page === "ten"
        ? lead("今日の10問", back("#hub/home", "ホーム"))
        : lead(
            "今日の10問の履歴",
            back(
              date ? "#hub/tenlog" : "#hub/history",
              date ? "専用履歴" : "履歴",
            ),
          );
    const id = today + "/" + answers.length;
    const feedback = answers.length > 0 && feedbackKey === id;
    if (page === "tenlog" && !answers.length) {
      showJournal(app, days, bank, esc, (body) => html(title + body));
      return;
    }
    if (page === "tenlog" || (!feedback && answers.length === tenLimit)) {
      html(title + reviewDay(date, answers, bank, esc));
      const filter = app.querySelector("#ten-mistakes");
      if (filter)
        filter.onchange = () => {
          for (const row of app.querySelectorAll('[data-hit="true"]'))
            row.hidden = filter.checked;
        };
      return;
    }
    const index = answers.length - Number(feedback);
    html(
      title +
        prompt(
          questionsFor(today, answers),
          answers,
          index,
          feedback,
          bank,
          esc,
        ),
    );
    if (feedback) {
      app.querySelector("#ten-next").onclick = async () => {
        feedbackKey = "";
        app.scrollTop = 0;
        await render();
        app.querySelector(".ten-question h2")?.focus({ preventScroll: true });
      };
      return;
    }
    const buttons = app.querySelectorAll("[data-ten-choice]");
    let busy = false;
    for (const button of buttons)
      button.onclick = async () => {
        if (busy || !current()) return;
        const next = recordTen(
          meta,
          today,
          index,
          Number(button.dataset.tenChoice),
        );
        if (!next) {
          await render();
          return;
        }
        busy = true;
        for (const b of buttons) b.disabled = true;
        try {
          await commitLibrary(values, { library: next });
          feedbackKey = today + "/" + (index + 1);
        } catch (e) {
          if (current())
            notify(
              e.name === "QuotaExceededError"
                ? "空き容量が不足しています。回答は保存されませんでした。"
                : e.message,
            );
        }
        if (!current()) return;
        await render();
        if (location.hash !== "#hub/ten") return;
        const nextButton = app.querySelector("#ten-next");
        nextButton?.focus({ preventScroll: true });
        nextButton?.scrollIntoView({ block: "nearest" });
      };
  };
}
