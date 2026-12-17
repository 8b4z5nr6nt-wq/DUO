const editable = /[a-z0-9]/i;
const characters = (s) => [...s].filter((c) => editable.test(c));

// Separators belong to the guide, never to a keystroke. Retain overtyped
// letters so a longer, incorrect answer cannot silently become correct.
export function formatSpelling(expected, text) {
  const typed = characters(text);
  if (!typed.length) return "";
  let index = 0,
    result = "";
  for (const c of expected) {
    if (editable.test(c)) {
      if (index === typed.length) break;
      result += typed[index++];
    } else result += c;
  }
  return result + typed.slice(index).join("");
}

export function spellingHTML(value, disabled, esc, expected) {
  const rows = ["qwertyuiop", "asdfghjkl", "⇧zxcvbnm⌫"];
  if (/\d/.test(expected)) rows.unshift("1234567890");
  return `<div class="spelling" data-no-swipe>
    <textarea aria-label="あなたの回答" placeholder="英語で入力" id="answer" rows="1" lang="en" inputmode="none" enterkeyhint="done" autocapitalize="none" autocomplete="off" autocorrect="off" spellcheck="false" ${disabled}>${esc(value)}</textarea>
    <div class="letter-guide" role="group"></div>
    <p class="typing-tip">スペース・記号は自動入力　Enter で回答</p>
    <div class="letter-keys" role="group" aria-label="英字キーボード">
      ${rows.map((row) => `<div>${[...row].map((key) => `<button type="button" data-letter="${key}" ${disabled} ${key === "⇧" ? 'aria-label="大文字" aria-pressed="false"' : key === "⌫" ? 'aria-label="1文字消す"' : ""}>${key}</button>`).join("")}</div>`).join("")}
    </div></div>`;
}

export function bindSpelling(root, expected) {
  const field = root.querySelector("#answer");
  const guide = root.querySelector(".letter-guide");
  const keys = root.querySelector(".letter-keys");
  const shift = keys.querySelector('[data-letter="⇧"]');
  const cells = [];
  for (const word of expected.split(/\s+/)) {
    const group = document.createElement("div");
    group.className = "guide-word";
    for (const c of word) {
      const cell = document.createElement("span");
      if (editable.test(c)) cells.push(cell);
      else {
        cell.textContent = c;
        cell.className = "fixed-letter";
      }
      group.append(cell);
    }
    guide.append(group);
  }
  const extra = document.createElement("b");
  guide.append(extra);
  const update = (event) => {
    if (event?.isComposing) return;
    const value = field.value;
    let pos = characters(value.slice(0, field.selectionStart)).length;
    const typed = characters(value);
    // Native Backspace may have removed only an automatic separator.
    if (
      event?.inputType === "deleteContentBackward" &&
      pos &&
      formatSpelling(expected, value) === previous
    ) {
      typed.splice(--pos, 1);
    }
    // Keep restored drafts and explicitly spaced pasted alternatives intact.
    const pasted =
      event?.inputType === "insertFromPaste" || event?.data?.length > 1;
    previous =
      !event ||
      /[^\x00-\x7F]/.test(event.data || "") ||
      (pasted && /\s/.test(value)) ||
      /^[a-z0-9]+$/i.test(expected)
        ? value
        : formatSpelling(expected, typed.join(""));
    if (field.value !== previous) {
      field.value = previous;
      const cursor = formatSpelling(
        expected,
        typed.slice(0, pos).join(""),
      ).length;
      field.setSelectionRange(cursor, cursor);
    }
    renderGuide();
  };
  const renderGuide = () => {
    const typed = characters(field.value);
    const pos = characters(field.value.slice(0, field.selectionStart)).length;
    const end = characters(field.value.slice(0, field.selectionEnd)).length;
    cells.forEach((cell, i) => {
      cell.classList.toggle("selected-letter", i >= pos && i < end);
      cell.textContent = typed[i] || "";
      cell.classList.toggle("next-letter", i === pos);
    });
    extra.textContent = typed.slice(cells.length).join("");
    guide.setAttribute(
      "aria-label",
      `${cells.length}文字中${typed.length}文字入力`,
    );
    const active = extra.textContent ? extra : cells[pos] || cells.at(-1);
    const rect = active.getBoundingClientRect(),
      box = guide.getBoundingClientRect();
    if (rect.bottom > box.bottom || rect.top < box.top)
      guide.scrollTop += rect.top - box.top - (box.height - rect.height) / 2;
  };
  let previous = "";
  field.setSelectionRange(field.value.length, field.value.length);
  update();
  field.addEventListener("input", update, true);
  if (matchMedia("(pointer: fine)").matches) {
    field.addEventListener("selectionchange", renderGuide);
    guide.addEventListener("click", (event) => {
      if (field.disabled) return;
      field.focus({ preventScroll: true });
      const i = cells.indexOf(event.target);
      if (i < 0) return;
      // Use the actual value so pasted alternatives retain their own spacing.
      const offsets = [...field.value.matchAll(/[a-z0-9]/gi)];
      const offset = offsets[i]?.index ?? field.value.length;
      field.setSelectionRange(offset, offset);
      renderGuide();
    });
  }
  const toggleCase = (upper) => {
    shift.setAttribute("aria-pressed", String(upper));
    for (const button of keys.querySelectorAll("button")) {
      const letter = button.dataset.letter;
      if (/^[a-z]$/.test(letter))
        button.textContent = upper ? letter.toUpperCase() : letter;
    }
  };
  keys.onmousedown = (event) => event.preventDefault();
  keys.onclick = (event) => {
    const key = event.target.closest("button")?.dataset.letter;
    if (!key || field.disabled) return;
    const upper = shift.getAttribute("aria-pressed") === "true";
    if (key === "⇧") return toggleCase(!upper);
    let start = field.selectionStart;
    const end = field.selectionEnd;
    if (key === "⌫" && start === end) {
      while (start && !editable.test(field.value[--start])) {}
    }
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
