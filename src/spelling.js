// Keep a native field for physical keyboards, paste and accessibility.
export function spellingHTML(value, disabled, esc) {
  const rows = ["qwertyuiop", "asdfghjkl", "⇧zxcvbnm", "'- ⌫"];
  return `<div class="spelling" data-no-swipe>
    <textarea aria-label="あなたの回答" placeholder="英語で入力" id="answer" rows="1" lang="en" enterkeyhint="done" autocapitalize="none" autocomplete="off" autocorrect="off" spellcheck="false" ${disabled}>${esc(value)}</textarea>
    <div class="letter-guide"></div>
    <div class="letter-keys" role="group" aria-label="英字キーボード">
      ${rows
        .map(
          (row) =>
            `<div>${[...row]
              .map(
                (key) =>
                  `<button type="button" data-letter="${key}" ${disabled} ${key === "⇧" ? 'aria-label="大文字" aria-pressed="false"' : key === "⌫" ? 'aria-label="1文字消す"' : ""}>${key === " " ? "スペース" : key}</button>`,
              )
              .join("")}</div>`,
        )
        .join("")}
    </div></div>`;
}

export function bindSpelling(root, expected) {
  const field = root.querySelector("#answer");
  const guide = root.querySelector(".letter-guide");
  const keys = root.querySelector(".letter-keys");
  const shift = keys.querySelector('[data-letter="⇧"]');
  const toggleCase = (upper) => {
    shift.setAttribute("aria-pressed", String(upper));
    for (const button of keys.querySelectorAll("button")) {
      const letter = button.dataset.letter;
      if (/^[a-z]$/.test(letter))
        button.textContent = upper ? letter.toUpperCase() : letter;
    }
  };
  const update = () => {
    const typed = [...field.value];
    guide.replaceChildren();
    for (const [index, character] of [...expected].entries()) {
      const cell = document.createElement("span");
      cell.textContent = typed[index] === " " ? "␣" : typed[index] || "";
      if (character === " ") cell.className = "word-space";
      if (index === typed.length) cell.classList.add("next-letter");
      guide.append(cell);
    }
    guide.setAttribute(
      "aria-label",
      `${expected.length}文字中${typed.length}文字入力`,
    );
  };
  update();
  field.addEventListener("input", update);
  keys.onmousedown = (event) => event.preventDefault();
  keys.onclick = (event) => {
    const key = event.target.closest("button")?.dataset.letter;
    if (!key || field.disabled) return;
    const upper = shift.getAttribute("aria-pressed") === "true";
    if (key === "⇧") return toggleCase(!upper);
    let start = field.selectionStart;
    const end = field.selectionEnd;
    if (key === "⌫" && start === end && start)
      start -= [...field.value.slice(0, start)].at(-1).length;
    field.setRangeText(
      key === "⌫" ? "" : upper ? key.toUpperCase() : key,
      start,
      end,
      "end",
    );
    if (upper) toggleCase(false);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  };
}
