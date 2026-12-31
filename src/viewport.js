// A standalone iPad can keep the portrait layout viewport after returning
// to landscape. Never infer fullscreen from orientation alone (Split View).
const near = (a, b) => Math.abs(a - b) < 3;
function tabletGeometry(view) {
  if (!navigator.standalone || !view || view.scale !== 1) return;
  const width = Math.max(screen.width, screen.height);
  const height = Math.min(screen.width, screen.height);
  if (height < 600 || width <= height) return;
  const landscape = screen.orientation?.type
    ? screen.orientation.type.startsWith("landscape")
    : Math.abs(window.orientation) === 90;
  if (!landscape) return;
  const full = (w, h) => near(w, width) && near(h, height);
  const swapped =
    full(innerHeight, innerWidth) || full(view.height, view.width);
  // The keyboard can shorten the visual viewport without resizing the
  // layout viewport. Never reset zoom or resize the app in that case.
  if (!swapped && (!full(innerWidth, innerHeight) || view.height < height - 80))
    return;
  return { width, height, swapped };
}

export function installViewport() {
  const meta = document.querySelector('meta[name="viewport"]');
  const original = meta.content;
  const style = document.body.style;
  let refreshing = false,
    repaired = false,
    timer,
    frame;

  function fit() {
    const view = window.visualViewport;
    const tablet = tabletGeometry(view);
    document.documentElement.classList.toggle(
      "tablet-recovery",
      !!tablet?.swapped,
    );
    if (!tablet) style.removeProperty("--reachable-width");
    if (tablet?.swapped) {
      style.setProperty("--tablet-width", tablet.width + "px");
      style.setProperty("--tablet-height", tablet.height + "px");
    } else {
      style.removeProperty("--tablet-width");
      style.removeProperty("--tablet-height");
    }
    if (view?.scale !== 1) {
      style.removeProperty("--visual-viewport-height");
      style.removeProperty("--outside-viewport");
      return;
    }
    const height = tablet?.swapped ? tablet.height : view.height;
    style.setProperty("--visual-viewport-height", height + "px");
    if (
      navigator.standalone &&
      screen.width === innerWidth &&
      matchMedia("(max-width: 600px) and (orientation: portrait)").matches
    ) {
      const outside = Math.max(
        0,
        screen.height - (view.height + view.offsetTop),
      );
      style.setProperty("--outside-viewport", outside + "px");
    } else style.removeProperty("--outside-viewport");
    return tablet;
  }

  // Recalculate WebKit's viewport as well as CSS. A CSS-only stretch can
  // leave the right-hand buttons outside the native hit-test region.
  function check() {
    const tablet = fit();
    if (!tablet) {
      repaired = false;
      return;
    }
    if (document.hidden || refreshing || document.querySelector("dialog[open]"))
      return;
    const right = document.elementFromPoint(
      tablet.width - 12,
      tablet.height / 2,
    );
    // When the edge is visible, measure the button in its normal position.
    // Measuring a previously relocated button would cause the bar to oscillate.
    if (right) style.removeProperty("--reachable-width");
    const pause = document.querySelector(".pen-study #pause");
    const rect = right && pause?.getBoundingClientRect();
    const missedButton =
      rect?.left > tablet.height &&
      !pause.contains(
        document.elementFromPoint(
          rect.left + rect.width / 2,
          rect.top + rect.height / 2,
        ),
      );
    // If the OS still clips hit testing, keep navigation and grading
    // reachable on the left until the right side responds again.
    if (!right || missedButton)
      style.setProperty("--reachable-width", tablet.height - 64 + "px");
    if (!tablet.swapped && right && !missedButton) {
      repaired = false;
      return;
    }
    if (repaired) return;
    repaired = true;
    refreshing = true;
    meta.content = original.replace(
      "width=device-width",
      "width=" + tablet.width + ",height=" + tablet.height,
    );
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        meta.content = original;
        refreshing = false;
        refresh();
      }),
    );
  }
  function refresh() {
    if (!frame)
      frame = requestAnimationFrame(() => {
        frame = 0;
        fit();
      });
    clearTimeout(timer);
    timer = setTimeout(check, 240);
  }
  for (const name of ["resize", "pageshow", "orientationchange", "focus"])
    window.addEventListener(name, refresh);
  screen.orientation?.addEventListener?.("change", refresh);
  document.addEventListener("visibilitychange", refresh);
  window.visualViewport?.addEventListener("resize", refresh);
  window.visualViewport?.addEventListener("scroll", refresh);
  // A tablet web clip may skip the final resize event on return.
  if (navigator.standalone) {
    // If the next touch lands entirely outside WebKit, it delivers no
    // pointer or resize event. Recheck while a tablet session is visible.
    if (Math.min(screen.width, screen.height) >= 600)
      window.setInterval(() => {
        if (!document.hidden && document.querySelector(".pen-study")) check();
      }, 1800);
    document.addEventListener("pointerup", refresh, {
      passive: true,
      capture: true,
    });
  }
  fit();
  refresh();
}
