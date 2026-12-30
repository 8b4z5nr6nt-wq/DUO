import { safeView, takeGrant, startSync } from "./account-sync.js";
import { reducesMotion } from "./motion.js";
import "./reading-pages.js";
import { installMenu, closeMenu } from "./menu.js";
import { createSubjectScreens, subjectPicker } from "./subject-cards.js";
import { createStudyApp } from "./study-app.js";
import {
  createStorage,
  upgradeDailyGoal,
  storageMessage,
  openStorage,
  saveStorage,
  librarySnapshot,
} from "./storage.js";
import { emptyState } from "./core.js";
import { installSwipeNavigation } from "./swipe.js";
import "./style.css";
import "./workspace.css";
import "./reference-theme.css";
import "./catalog.css";
import "./landscape.css";
import "./setup.css";
import "./choice-board.css";
import "./translation.css";
import "./pen-study.css";
import { createWorkspace, applyDisplay } from "./workspace-ui.js";

const syncGrant = takeGrant();
const appVersion = __APP_VERSION__;
const app = document.querySelector("#app");
const installedDisplay = window.matchMedia("(display-mode: standalone)");
function syncInstalledDisplay() {
  document.documentElement.classList.toggle(
    "installed-app",
    installedDisplay.matches || navigator.standalone === true,
  );
}
syncInstalledDisplay();
installedDisplay.addEventListener("change", syncInstalledDisplay);
const esc = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
function notify(text, tone = "error") {
  const el = document.querySelector("#notice");
  document.querySelector("#notice-message").textContent = text;
  el.dataset.tone = tone;
  el.hidden = !text;
}
function versionCard() {
  return `<section class="card version-card" aria-labelledby="version-heading"><div><h2 id="version-heading">現在表示中のバージョン</h2></div><strong class="version-number">v${esc(appVersion)}</strong><a class="button" href="${refreshURL()}" data-refresh-app>最新版を開く</a></section>`;
}
const subjectScreens = createSubjectScreens(app, esc, notify, versionCard);
const geographyRoot = "#subject/geography";
const setSaving = (saving) => {
  document.querySelector("#menu-toggle").disabled = saving;
};
const engineOptions = { esc, notify, versionCard, setSaving };
const englishStudy = createStudyApp(app.cloneNode(false), {
  ...engineOptions,
  storage: { open: openStorage, save: saveStorage },
});
const geographyStudy = createStudyApp(app.cloneNode(false), {
  ...engineOptions,
  geography: true,
  prefix: geographyRoot,
  storage: createStorage("subject:geography", emptyState),
});
let activeStudy = null;
let main = app;
installSwipeNavigation(document.body, {
  selector: "#app [data-swipe-surface]",
  previous: () => activeStudy?.previous() ?? false,
  next: () => activeStudy?.next() ?? false,
});
const pause = () => activeStudy?.pauseForLeaving();
installMenu(pause);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) pause();
});
window.addEventListener("pagehide", pause);
let clock;
function syncClock() {
  clearInterval(clock);
  if (!document.hidden && activeStudy && main.dataset.screen === "learn")
    clock = setInterval(() => activeStudy?.tick(), 200);
}
document.addEventListener("visibilitychange", syncClock);

const subjectHomes = [
  "#home",
  "#subject/geography",
  "#subject/ja",
  "#subject/history",
];
const workspace = createWorkspace(app, notify, versionCard);
if (!location.hash) window.history.replaceState(null, "", "#hub/home");
window.addEventListener("library-commit", ({ detail }) => {
  if (detail.includes("current")) englishStudy.invalidate();
  if (detail.includes("subject:geography")) geographyStudy.invalidate();
  for (const id of ["ja", "history"])
    if (detail.includes("subject:" + id)) subjectScreens.invalidate(id);
});
const tabDestinations = {
  home: "home",
  setup: "study",
  progress: "history",
  data: "data",
  catalog: "catalog",
};
const tabGroup = {
  ten: "setup",
  tenlog: "progress",
  test: "progress",
  entry: "progress",
  records: "progress",
  history: "progress",
  calendar: "progress",
  testedit: "progress",
  item: "data",
  manage: "data",
  backup: "data",
  sync: "data",
  read: "catalog",
  transfer: "data",
  study: "setup",
};
let lastLocation = "";
const positions = new Map();
let routeChange = 0;
let routeAnimations = [];

function revealItems(screen) {
  const root = screen.querySelector(":scope > :is(.workspace, .learning, .home-layout, #setup-form)") || screen;
  const items = Array.from(root.children).flatMap((item) =>
    item.matches(".home-actions, .home-links, .action-menu, .ws-section, .bookshelf, .home-agenda")
      ? Array.from(item.children)
      : [item],
  );
  return items.filter((item) => !item.hidden && item.getClientRects().length)
    .slice(0, 16)
    .map((item, index) => item.animate(
      [{ opacity: 0 }, { opacity: 1 }],
      { duration: 200, delay: Math.min(index, 6) * 32, fill: "backwards", easing: "ease-out" },
    ));
}

async function render() {
  const change = ++routeChange;
  for (const animation of routeAnimations) animation.cancel();
  routeAnimations = [];
  closeMenu();
  document.body.classList.remove("browse-view");
  const [route, ...parts] = (location.hash.slice(1) || "subjects").split("/");
  const isWorkspace = route === "hub";
  const inSubject = route === "subject";
  const atPicker = route === "subjects";
  const about = route === "about";
  const geography = inSubject && parts[0] === "geography";
  if (inSubject && parts[0] === "time") {
    location.replace(geographyRoot);
    return;
  }
  const useSubjectCards = inSubject && ["ja", "history"].includes(parts[0]);
  const history = inSubject && parts[0] === "history";
  const engine = geography
    ? geographyStudy
    : inSubject || atPicker || about || isWorkspace
      ? null
      : englishStudy;
  if (activeStudy !== engine) {
    pause();
    activeStudy?.disposeCanvases();
    activeStudy = engine;
  }
  if (lastLocation) positions.set(lastLocation, main.scrollTop);
  const previous = lastLocation;
  lastLocation = location.hash;
  const nextMain = engine?.app ?? app;
  if (main !== nextMain) {
    main.replaceWith(nextMain);
    main = nextMain;
  }
  setSaving(engine?.busy() ?? false);
  if (useSubjectCards || geography)
    document.body.dataset.subjectTheme = parts[0];
  else delete document.body.dataset.subjectTheme;
  const subjectRoot = `#subject/${parts[0]}`;
  const subjectName = geography
    ? "地理総合"
    : history
      ? "歴史総合"
      : parts[0] === "ja" && inSubject
        ? "国語"
        : engine
          ? "英語"
          : "";
  const subjectHome = inSubject ? subjectRoot : "#home";
  if (subjectName && subjectHomes.includes(subjectHome)) {
    try {
      localStorage.setItem("duo-last-subject-home", subjectHome);
    } catch {
      /* Optional shortcut. */
    }
  }
  const switcher = document.querySelector("#subject-switch");
  switcher.hidden = !subjectName;
  document.querySelector("#workspace-brand").hidden = !isWorkspace;
  switcher.textContent = subjectName;
  switcher.setAttribute("aria-label", subjectName + "・科目を切り替える");
  document.querySelector(".version-badge").href = isWorkspace
    ? "#hub/settings/about"
    : geography || useSubjectCards
      ? subjectRoot + "/settings"
      : engine
        ? "#settings"
        : "#about";
  const studyRoute = geography ? parts[1] || "home" : route;
  for (const link of document.querySelectorAll("[data-study-page]")) {
    const page = link.dataset.studyPage;
    link.hidden = !engine;
    if (page === "daily")
      link.textContent = geography ? "復習10問" : "単語の復習10問";
    link.href = geography
      ? page === "home"
        ? geographyRoot
        : geographyRoot + "/" + page
      : "#" + page;
  }
  for (const link of document.querySelectorAll("[data-subject-page]")) {
    const page = link.dataset.subjectPage;
    link.hidden =
      !useSubjectCards || (link.hasAttribute("data-history-only") && !history);
    if (!link.hidden) link.href = page ? `${subjectRoot}/${page}` : subjectRoot;
    if (!page) link.textContent = history ? "ホーム" : "科目のホーム";
    if (page === "data")
      link.textContent = history ? "データ" : "JSONを取り込む";
  }
  main.dataset.screen = isWorkspace
    ? "hub-" + (parts[0] || "home")
    : useSubjectCards
      ? parts[1] || "home"
      : studyRoute === "test-range"
        ? "setup"
        : studyRoute;
  const tabs = document.querySelector("#subject-tabs");
  const screen = main.dataset.screen;
  syncClock();
  tabs.hidden = ["learn", "quick", "resume", "pick-range"].includes(screen);
  const japanese = useSubjectCards && !history;
  const tabRoutes = Object.keys(tabDestinations);
  const search = document.querySelector("#header-search");
  search.hidden = tabs.hidden || japanese || isWorkspace || !subjectName;
  search.href = isWorkspace
    ? "#hub/catalog"
    : inSubject
      ? subjectRoot + "/search"
      : "#search";
  const searching = ["search", "detail", "section"].includes(screen);
  if (searching) search.setAttribute("aria-current", "page");
  else search.removeAttribute("aria-current");
  document.querySelector("#workspace-settings").hidden =
    tabs.hidden || !isWorkspace;
  const currentTab = isWorkspace
    ? tabGroup[parts[0]] || parts[0]
    : atPicker
      ? "setup"
      : history && screen === "detail" && parts[3] === "progress"
        ? "progress"
        : searching
          ? "catalog"
          : screen === "edit"
            ? "data"
            : screen === "result"
              ? japanese
                ? "home"
                : "progress"
              : ["daily", "schedule", "review"].includes(screen)
                ? "setup"
                : screen;
  for (const tab of tabs.querySelectorAll("a")) {
    const page = tab.dataset.tab;
    tab.hidden = !tabRoutes.includes(page);
    tab.href = "#hub/" + tabDestinations[page];
    if (page === currentTab) tab.setAttribute("aria-current", "page");
    else tab.removeAttribute("aria-current");
  }
  if (!tabs.hidden) {
    for (const link of document.querySelectorAll(
      "#app-menu [data-study-page], #app-menu [data-subject-page]",
    )) {
      const page = link.dataset.studyPage ?? link.dataset.subjectPage;
      if (page === "search" && !search.hidden) link.hidden = true;
    }
  }
  const navRoute = ["detail", "section", "pick-range"].includes(studyRoute)
    ? "search"
    : ["learn", "result"].includes(studyRoute)
      ? "setup"
      : studyRoute;
  const subjectPage =
    { learn: "setup", detail: "search" }[parts[1]] || parts[1];
  const activeHash = geography
    ? navRoute === "home"
      ? geographyRoot
      : `${geographyRoot}/${navRoute}`
    : inSubject
      ? subjectPage
        ? `${subjectRoot}/${subjectPage}`
        : subjectRoot
      : "#" + navRoute;
  document
    .querySelectorAll("#app-menu nav a")
    .forEach((a) =>
      a.classList.toggle("active", !a.hidden && a.hash === activeHash),
    );
  if (isWorkspace) await workspace.render();
  else if (engine)
    await engine.render(studyRoute, geography ? parts.slice(2) : parts);
  else if (about)
    app.innerHTML =
      versionCard() + '<a class="button" href="#subjects">科目を選ぶ</a>';
  else if (atPicker) app.innerHTML = subjectPicker();
  else await subjectScreens.render(...parts);
  if (change !== routeChange) return;
  main.scrollTop = positions.get(location.hash) || 0;
  if (previous && document.activeElement === document.body) {
    const h = main.querySelector("h1");
    if (h) {
      h.tabIndex = -1;
      h.focus({ preventScroll: true });
    }
  }
  if (previous && previous !== location.hash && !reducesMotion()) {
    routeAnimations = revealItems(main);
  }
}
document.querySelector("#notice-close").onclick = () => notify("");
window.addEventListener("hashchange", () => {
  notify("");
  render();
});
document.addEventListener("keydown", (event) => {
  if (
    !activeStudy ||
    document.querySelector("dialog[open]") ||
    event.defaultPrevented ||
    event.isComposing ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey ||
    window.getSelection()?.isCollapsed === false
  )
    return;
  if (
    event.target.closest(
      'input, textarea, select, [contenteditable]:not([contenteditable="false"]), nav, [data-no-swipe]',
    )
  )
    return;
  if (/^[1-4]$/.test(event.key) && !event.repeat) {
    const choice = document.querySelector(`:is(#answer-form, .multi-choice .active-tile) [data-choice="${Number(event.key) - 1}"]:enabled`);
    if (choice) {
      event.preventDefault();
      choice.click();
      return;
    }
  }
  const action =
    event.key === "ArrowLeft"
      ? "previous"
      : event.key === "ArrowRight"
        ? "next"
        : null;
  if (action && activeStudy[action]()) event.preventDefault();
});
document.addEventListener("click", (event) => {
  if (
    event.target.closest("[data-refresh-app]") &&
    ([englishStudy, geographyStudy].some(
      (engine) => engine.hasStudy() || engine.busy(),
    ) ||
      subjectScreens.saving())
  ) {
    event.preventDefault();
    notify("途中の学習を記録して終了し、保存が完了してから更新してください。");
    return;
  }
  const anchor = event.target.closest('a[href^="#"]');
  if (anchor && !activeStudy?.onLearn(anchor.hash)) pause();
});
function refreshURL() {
  return location.hostname.endsWith(".workers.dev")
    ? "/auth/refresh"
    : `${location.pathname}?duo-update=${Date.now()}`;
}
function updateNotice(message) {
  const notice = document.querySelector("#app-update");
  notice.querySelector("p").textContent = message;
  notice.hidden = false;
}
let offlineReady = false;
function connection() {
  const el = document.querySelector("#connection");
  const description = `${navigator.onLine ? "オンライン" : "オフライン"} · ${offlineReady ? "オフライン準備完了" : "準備中"}`;
  el.textContent = !navigator.onLine
    ? "オフライン"
    : offlineReady
      ? "オフライン準備完了"
      : "準備中";
  el.setAttribute("aria-label", description);
  el.title = description;
}
window.addEventListener("online", connection);
window.addEventListener("offline", connection);
async function init() {
  try {
    await upgradeDailyGoal();
  } catch (error) {
    notify(storageMessage(error));
  }
  if (!location.hash.startsWith("#hub/"))
    librarySnapshot(["library"])
      .then(({ library }) => applyDisplay(library))
      .catch(() => {});
  window.addEventListener("sync-applied", () => {
    if (safeView()) void workspace.render();
  });
  window.addEventListener("sync-warning", e => notify(e.detail));
  await render();
  startSync(syncGrant);
  document.querySelector("#app-update [data-refresh-app]").href = refreshURL();
  connection();
  if ("serviceWorker" in navigator && import.meta.env.PROD) {
    try {
      let hadController = !!navigator.serviceWorker.controller;
      navigator.serviceWorker.addEventListener("controllerchange", () => {
        if (hadController)
          updateNotice(
            "更新の準備ができました。",
          );
        hadController = true;
      });
      const registration = await navigator.serviceWorker.register(
        `${import.meta.env.BASE_URL}sw.js`,
        { updateViaCache: "none" },
      );
      if (registration.active)
        registration.update().catch(() => {
          if (navigator.onLine)
            updateNotice(
              "更新を確認できませんでした。通信を確認し、「最新版を開く」を押してください。",
            );
        });
      window.addEventListener("online", () => {
        registration
          .update()
          .catch(() =>
            updateNotice(
              "更新を確認できませんでした。通信を確認し、「最新版を開く」を押してください。",
            ),
          );
      });
      await navigator.serviceWorker.ready;
      offlineReady = true;
      connection();
    } catch {
      offlineReady = !!navigator.serviceWorker.controller;
      connection();
      if (navigator.onLine)
        updateNotice(
          "更新を確認できませんでした。通信を確認し、「最新版を開く」を押してください。",
        );
    }
  } else if (import.meta.env.DEV) {
    document.querySelector("#connection").textContent =
      "開発モード（PWAはビルド後に確認）";
  }
}
init();

// Mobile Safari reports the keyboard in the visual viewport. Leave pinch zoom
// to the browser and size the app to the visible area.
function fitVisualViewport() {
  const viewport = window.visualViewport;
  const style = document.body.style;
  if (viewport?.scale !== 1) {
    style.removeProperty("--visual-viewport-height");
    style.removeProperty("--outside-viewport");
    return;
  }
  style.setProperty("--visual-viewport-height", viewport.height + "px");
  // Only use the device size to reduce padding on a full-width iPhone web clip.
  // The shell itself always fits inside the visible viewport.
  if (navigator.standalone && screen.width === innerWidth && matchMedia("(max-width: 600px) and (orientation: portrait)").matches) {
    const outside = Math.max(0, screen.height - (viewport.height + viewport.offsetTop));
    style.setProperty("--outside-viewport", outside + "px");
  } else style.removeProperty("--outside-viewport");
}
window.visualViewport?.addEventListener("resize", fitVisualViewport);
window.visualViewport?.addEventListener("scroll", fitVisualViewport);
window.addEventListener("resize", fitVisualViewport);
window.addEventListener("pageshow", fitVisualViewport);
fitVisualViewport();
