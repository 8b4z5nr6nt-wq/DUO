import { readInk } from "./ink-reader.js";
import { gradeInk, matchesInk } from "./ink-grading.js";

export function inkResultHTML() {
  return `<div class="ink-reading">
    <div role="status" aria-live="polite" class="ink-verdict">
      <strong id="ink-verdict">読み取り中…</strong><span id="ink-text"></span>
    </div>
    <button id="ink-edit" type="button" hidden>読み取りを修正</button>
    <details id="ink-source" hidden><summary>読み取り全文</summary><p></p></details>
    <form id="ink-correction" hidden>
      <textarea id="ink-revision" rows="2" aria-label="読み取った文字" autocomplete="off" autocorrect="off" spellcheck="false" maxlength="2000"></textarea>
      <button class="primary">再判定</button><button type="button" id="ink-cancel">戻る</button>
    </form>
    <button type="button" id="ink-alternative" hidden></button>
    <p id="ink-advice" class="muted">端末内で自動判定します。先に自己採点もできます。</p>
  </div>`;
}

export function bindInkReview(app, study, item, items, onNext) {
  const get = (selector) => app.querySelector(selector);
  const root = get(".ink-reading");
  if (!root) return;
  const { drawing, direction, config } = study;
  const verdict = get("#ink-verdict"),
    text = get("#ink-text"),
    advice = get("#ink-advice");
  const alternative = get("#ink-alternative");
  const source = get("#ink-source");
  const solution = get(".pen-solution > div");
  const original = [...solution.childNodes];
  const englishSentence = direction === "ja-en" && item.kind === "sentence";
  function showComparison(review, collapsed) {
    source.hidden = !collapsed;
    source.open = false;
    source.querySelector("p").textContent = collapsed ? reading : "";
    solution.replaceChildren(...original);
    if (!review) return;
    const first = solution.firstChild;
    if (first?.nodeType !== Node.TEXT_NODE) return;
    // Only annotate the main answer. Keep the original text and aliases.
    const fragment = document.createDocumentFragment();
    let index = 0;
    for (const word of first.textContent.split(/(\s+)/)) {
      if (!/[\p{L}\p{N}]/u.test(word)) {
        fragment.append(word);
        continue;
      }
      if (review.indices.includes(index)) {
        const mark = document.createElement("mark");
        mark.textContent = word;
        mark.className =
          review.missing.includes(index) || review.possible.includes(index)
            ? "ink-missing"
            : "ink-check";
        fragment.append(mark);
      } else fragment.append(word);
      index++;
    }
    first.replaceWith(fragment);
  }
  const edit = get("#ink-edit"),
    correction = get("#ink-correction"),
    input = get("#ink-revision");
  const next = get("#ink-next"),
    change = get("#ink-change"),
    dropdown = get("#correctness");
  const manual = app.querySelectorAll(
    '[data-pen-grade="correct"],[data-pen-grade="incorrect"]',
  );
  let reading = "",
    grade = "unknown",
    touched = false;

  function controls(auto) {
    next.hidden = change.hidden = !auto;
    for (const button of manual) button.hidden = auto;
  }
  function show(result) {
    grade = result.grade;
    const auto = grade !== "unknown";
    reading = result.text || "";
    root.dataset.result = grade;
    verdict.textContent = auto
      ? grade === "correct"
        ? "✓ 正解"
        : "不正解"
      : "自己採点";
    const collapsed =
      !!result.review ||
      (englishSentence && !auto && !result.alternative && reading.length > 40);
    text.textContent = reading && !collapsed ? "読み取り　" + reading : "";
    showComparison(result.review, collapsed);
    if (result.review) {
      const { words, indices } = result.review;
      if (!auto) verdict.textContent = "要確認";
      text.textContent = `${words.length}語中${words.length - indices.length}語一致`;
    }
    edit.hidden = !reading;
    const option = result.alternative;
    alternative.hidden = !option && !result.suggestion;
    if (result.suggestion) {
      alternative.textContent =
        result.suggestion.map(({ from, to }) => from + " → " + to).join("　") +
        "　この綴りで書いた";
      alternative.onclick = () => {
        touched = true;
        show({ text: item.en, grade: "correct" });
      };
    } else if (option) {
      alternative.textContent = `「${option.from}」を「${option.to}」に修正`;
      alternative.onclick = () => {
        touched = true;
        show({ text: option.text, grade: "correct" });
      };
    }
    if (result.review) {
      const { words, indices, missing, possible } = result.review;
      const gaps = [...missing, ...possible].sort((a, b) => a - b);
      const note = gaps.length
        ? `「${gaps.map((i) => words[i].replace(/[.,!?]+$/, "")).join(" ")}」が抜けていないか確認してください。`
        : "";
      advice.textContent = result.suggestion
        ? "下線の語を正解どおりに書いた場合だけ、上の候補を選んでください。"
        : note +
          (indices.length > gaps.length
            ? "黄色の下線は筆跡と見比べてください。"
            : auto
              ? "書いてあれば判定を変更できます。"
              : "筆跡を見て採点してください。");
    } else if (result.nearbyNumber) {
      advice.textContent = `読み取った文は例文${result.nearbyNumber}に近いです。今回の出題は例文${item.number}です。`;
    } else if (result.reason === "different") {
      advice.textContent = "文全体が登録された正解と大きく異なります。";
    } else if (result.reason === "spelling") {
      advice.textContent =
        "正解と少しだけ違います。読み取りミスか、書いたスペルの違いかを確認してください。";
    } else if (option) {
      advice.textContent =
        "読み取りが分かれました。筆跡に合う場合だけ修正してください。";
    } else if (auto) {
      advice.textContent =
        grade === "incorrect" && direction === "en-ja"
          ? "登録された答えと表記が違います。意味が合っていれば判定を変更できます。"
          : "";
    } else {
      advice.textContent = result.unavailable
        ? "文字認識を利用できません。初回の読み込みには通信が必要です。"
        : "はっきり読み取れませんでした。筆跡を見て採点してください。";
    }
    advice.hidden = !advice.textContent;
    dropdown.value = grade;
    controls(auto);
  }

  next.onclick = () => onNext(grade, reading);
  change.onclick = () => {
    touched = true;
    controls(false);
    verdict.textContent = "自己採点";
    root.dataset.result = "unknown";
    dropdown.value = "unknown";
    advice.hidden = false;
    advice.textContent = "下のボタンで正解か不正解を選んでください。";
  };
  dropdown.addEventListener("change", () => {
    touched = true;
    controls(false);
    verdict.textContent = "自己採点";
    root.dataset.result = "unknown";
    advice.hidden = true;
  });
  edit.onclick = () => {
    touched = true;
    edit.hidden = true;
    correction.hidden = false;
    alternative.disabled = next.disabled = change.disabled = true;
    input.value = reading;
    input.focus();
  };
  get("#ink-cancel").onclick = () => {
    correction.hidden = true;
    alternative.disabled = next.disabled = change.disabled = false;
    edit.hidden = false;
  };
  correction.onsubmit = (e) => {
    e.preventDefault();
    const revision = input.value.trim();
    if (!revision) return;
    correction.hidden = true;
    alternative.disabled = next.disabled = change.disabled = false;
    show({
      text: revision,
      grade: matchesInk(revision, item, direction, config)
        ? "correct"
        : "incorrect",
    });
  };
  if (study.paused) {
    verdict.textContent = "一時停止中";
    advice.hidden = true;
    return;
  }
  readInk(drawing, englishSentence).then(({ lines, unavailable }) => {
    if (!root.isConnected || touched || study.drawing !== drawing) return;
    show(
      unavailable
        ? { grade: "unknown", unavailable }
        : gradeInk(lines, item, direction, config, items),
    );
  });
}
