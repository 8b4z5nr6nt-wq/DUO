const illustrations = {
  card: `<g transform="rotate(-12 49 32)">
    <rect x="18" y="9" width="63" height="44" rx="7" fill="#689ee9" stroke="#2b5897"/>
    <path d="M25 16h45" stroke="#b4dbff"/>
  </g>
  <g transform="rotate(7 56 38)">
    <rect x="25" y="19" width="64" height="44" rx="7" fill="#accdfb" stroke="#2b5897"/>
    <rect x="25" y="15" width="64" height="44" rx="7" fill="#fffdf7" stroke="#2b5897"/>
    <path d="M70 15v17l6-4 6 4V15" fill="#ff9368" stroke="#b5462a"/>
    <path d="M37 47l8-21h3l8 21m-16-7h13" stroke="#254f89" stroke-width="4"/>
    <path d="M63 45h15M63 39h8" stroke="#7da5d7" stroke-width="3"/>
  </g>`,
  choice: `<g transform="rotate(-6 52 35)">
    <rect x="23" y="11" width="58" height="53" rx="8" fill="#83caba" stroke="#216358"/>
    <rect x="23" y="7" width="58" height="53" rx="8" fill="#f7fffb" stroke="#216358"/>
    <path d="M34 18h2m7 0h25M34 40h2m7 0h25M34 50h2m7 0h18" stroke="#72afa7" stroke-width="3"/>
    <rect x="17" y="22.5" width="70" height="13" rx="4" fill="#23ad89" stroke="#146455"/>
    <path d="m25 29 3 3 5-6m8 3h26" stroke="white" stroke-width="2.5"/>
  </g>
  <path d="M69 32l25 9-10 4 6 10-6 3-6-10-7 8z" fill="#ffd789" stroke="#784721" stroke-width="2.4"/>`,
  handwriting: `<g transform="rotate(-6 54 36)">
    <rect x="17" y="10" width="68" height="55" rx="7" fill="#efb876" stroke="#955d2a"/>
    <rect x="17" y="6" width="68" height="54" rx="7" fill="#fffaf1" stroke="#955d2a"/>
    <path d="M29 7v52" stroke="#ffc5af"/><path d="M21 21h60M21 33h60M21 45h60" stroke="#a0c8e0" stroke-width="1.5"/>
    <path d="M36 45q7-22 12-23t-4 21q-2 5 5 1t8-2" stroke="#425792" stroke-width="3"/>
    <path d="m59 44 4-13L88 6q7-4 8 6L71 38z" fill="#ffce60" stroke="#8b4a2b"/>
    <path d="m63 31 8 7-12 6z" fill="#ffebd1" stroke="#8b4a2b"/>
    <path d="M83 11l8 7" stroke="#8b4a2b" stroke-width="3"/>
  </g>`,
  text: `<g transform="rotate(-5 54 36)">
    <rect x="12" y="19" width="84" height="42" rx="8" fill="#9985d9" stroke="#503887"/>
    <rect x="12" y="14" width="84" height="42" rx="8" fill="#edeaff" stroke="#503887"/>
    <path d="M23 25h61M23 35h61" stroke="#8872ce" stroke-width="6" stroke-dasharray="1 11"/>
    <path d="M23 45h1m12 0h32" stroke="#7159aa" stroke-width="6"/>
    <rect x="76" y="41" width="13" height="8" rx="3" fill="#ffac79" stroke="#a65131"/>
    <rect x="38" y="3" width="23" height="23" rx="5" fill="#bcacf7" stroke="#503887"/>
    <rect x="38" y="1" width="23" height="21" rx="5" fill="#fffaff" stroke="#503887"/>
    <path d="M45 16l4-10h1l4 10m-7-3h5" stroke="#503887" stroke-width="2.6"/>
  </g>`,
};
export function modeIcon(mode) {
  return `<svg viewBox="0 0 108 72" aria-hidden="true" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${illustrations[mode]}</svg>`;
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
