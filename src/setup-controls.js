const illustrations = {
  card: '<rect x="5" y="6" width="22" height="15" rx="3"/><path d="m10 5 15-2q3 0 3 3l2 12M10 12h12m-12 4h8"/>',
  choice:
    '<path d="M12 4h15M12 10h15M12 16h15M12 22h15"/><g fill="currentColor"><circle cx="5" cy="4" r="1.4"/><circle cx="5" cy="10" r="1.4"/><circle cx="5" cy="16" r="1.4"/><circle cx="5" cy="22" r="1.4"/></g>',
  text: '<rect x="2" y="4" width="28" height="17" rx="3"/><path stroke-dasharray="1 3.5" d="M6 9h21M6 13h21"/><path d="M10 17h12"/>',
};
export function modeIcon(mode) {
  return `<svg viewBox="0 0 32 25" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round">${illustrations[mode]}</svg>`;
}
export function chips(field, choices, label) {
  return `<div class="setting-chips" role="group" aria-label="${label}">${choices.map(([value, text]) => `<button type="button" data-field="${field}" data-value="${value}" aria-pressed="false">${text}</button>`).join("")}</div>`;
}
export function sheet(id, title, body) {
  return `<dialog class="settings-sheet" id="${id}" aria-labelledby="${id}-title"><div class="sheet-head"><h2 id="${id}-title">${title}</h2><button type="button" data-dismiss>完了</button></div><div class="sheet-body">${body}</div></dialog>`;
}
// A sheet gets one same-URL history entry so iOS Back dismisses it in place.
window.addEventListener("popstate", () => {
  const open = document.querySelector("dialog.settings-sheet[open]");
  if (open && history.state?.setupSheet !== open.id) open.close();
  const restore = history.state?.setupSheet;
  if (restore && location.hash.includes("setup")) {
    const next = document.getElementById(restore);
    if (next?.matches("dialog.settings-sheet:not([open])")) next.showModal();
  }
});
export function bindSheets(form) {
  form.querySelectorAll("[data-open-sheet]").forEach((button) => {
    button.onclick = () => {
      const dialog = form.querySelector("#" + button.dataset.openSheet);
      history.pushState({ setupSheet: dialog.id }, "");
      dialog.showModal();
    };
  });
  for (const dialog of form.querySelectorAll("dialog")) {
    const dismiss = () => {
      if (history.state?.setupSheet === dialog.id) history.back();
      else dialog.close();
    };
    dialog.querySelector("[data-dismiss]").onclick = dismiss;
    dialog.oncancel = (event) => {
      event.preventDefault();
      dismiss();
    };
    dialog.addEventListener("click", (event) => {
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      if (
        event.clientX < rect.left ||
        event.clientX > rect.right ||
        event.clientY < rect.top ||
        event.clientY > rect.bottom
      )
        dismiss();
    });
  }
  const current = document.getElementById(history.state?.setupSheet);
  if (current && form.contains(current)) current.showModal();
}
