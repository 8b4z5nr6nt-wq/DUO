import { reducesMotion } from "./motion.js";
// Keep long screens in named, viewport-sized pages. The same live form fields
// stay mounted when moving between pages, including unsaved edits.
export function screenPages(groups) {
  const available = groups.filter(([, nodes]) => nodes.length);
  if (available.length < 2) return;
  const chooser = document.createElement("div");
  chooser.className = "screen-chooser";
  chooser.setAttribute("role", "group");
  chooser.setAttribute("aria-label", "表示する内容");
  const pages = document.createElement("div");
  pages.className = "screen-pages";
  available[0][1][0].before(chooser, pages);
  for (const [name, nodes] of available) {
    const button = document.createElement("button");
    const index = chooser.children.length;
    button.type = "button";
    button.textContent = name;
    button.setAttribute("aria-pressed", String(!index));
    button.onclick = () => show(index, true);
    chooser.append(button);
    const pane = document.createElement("section");
    pane.className = "screen-pane";
    pane.setAttribute("aria-label", name);
    pages.append(pane);
    pane.append(...nodes);
  }
  const mark = (index) => {
    [...chooser.children].forEach((button, i) =>
      button.setAttribute("aria-pressed", String(i === index)),
    );
  };
  let destination = null;
  const show = (index, animate = false) => {
    destination = index;
    pages.scrollTo({
      left: pages.children[index].offsetLeft,
      behavior: animate && !reducesMotion() ? "smooth" : "instant",
    });
    mark(index);
  };
  // Keep the tapped tab selected while the pane travels past intermediate tabs.
  const followGesture = () => { destination = null; };
  pages.addEventListener("pointerdown", followGesture, { passive: true });
  pages.addEventListener("wheel", followGesture, { passive: true });
  pages.addEventListener("keydown", followGesture);
  pages.onscroll = () => {
    if (!pages.clientWidth) return;
    if (destination !== null) {
      if (Math.abs(pages.scrollLeft - pages.children[destination].offsetLeft) > 1) return;
      destination = null;
    }
    mark(Math.min(chooser.children.length - 1, Math.round(pages.scrollLeft / pages.clientWidth)));
  };
  pages.addEventListener("focusin", (event) => {
    const page = event.target.closest(".screen-pane");
    if (page?.parentElement === pages) show([...pages.children].indexOf(page));
  });
}
