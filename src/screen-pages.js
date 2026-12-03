// Keep long screens in named, viewport-sized pages. The same live form fields
// stay mounted when moving between pages, including unsaved edits.
export function screenPages(groups) {
  const available = groups.filter(([, nodes]) => nodes.length);
  if (available.length < 2) return;
  const chooser = document.createElement("select");
  chooser.className = "screen-chooser";
  chooser.setAttribute("aria-label", "表示する内容");
  const pages = document.createElement("div");
  pages.className = "screen-pages";
  available[0][1][0].before(chooser, pages);
  for (const [name, nodes] of available) {
    chooser.add(new Option(name, String(chooser.length)));
    const pane = document.createElement("section");
    pane.className = "screen-pane";
    pane.setAttribute("aria-label", name);
    pages.append(pane);
    pane.append(...nodes);
  }
  const show = (index) => {
    pages.scrollLeft = pages.children[index].offsetLeft;
    chooser.selectedIndex = index;
  };
  chooser.onchange = () => show(chooser.selectedIndex);
  pages.onscroll = () => {
    if (pages.clientWidth)
      chooser.selectedIndex = Math.min(
        chooser.length - 1,
        Math.round(pages.scrollLeft / pages.clientWidth),
      );
  };
  pages.addEventListener("focusin", (event) => {
    const page = event.target.closest(".screen-pane");
    if (page?.parentElement === pages) show([...pages.children].indexOf(page));
  });
}
