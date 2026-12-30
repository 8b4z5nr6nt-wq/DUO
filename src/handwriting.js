export const MAX_STROKES = 256;
export const MAX_POINTS = 20000;

export function emptyDrawing() {
  return { version: 1, width: 1000, height: 500, strokes: [] };
}

/** Validate untrusted backups and keep only bounded numeric drawing data. */
export function normalizeDrawing(value) {
  const fail = () => {
    throw Error("手書き回答の形式が不正です。");
  };
  if (
    !value ||
    value.version !== 1 ||
    !Number.isInteger(value.width) ||
    !Number.isInteger(value.height) ||
    value.width < 100 ||
    value.width > 4000 ||
    value.height < 100 ||
    value.height > 4000 ||
    value.width / value.height < 0.25 ||
    value.width / value.height > 8 ||
    !Array.isArray(value.strokes) ||
    value.strokes.length > MAX_STROKES
  )
    fail();
  let count = 0;
  const strokes = value.strokes.map((stroke) => {
    if (
      !Array.isArray(stroke) ||
      !stroke.length ||
      stroke.length > MAX_POINTS - count
    )
      fail();
    count += stroke.length;
    return stroke.map((point) => {
      if (
        !point ||
        ![point.x, point.y, point.p].every(
          (n) =>
            typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 1,
        )
      )
        fail();
      return { x: point.x, y: point.y, p: point.p };
    });
  });
  return {
    version: 1,
    width: value.width,
    height: value.height,
    strokes,
  };
}

export function hasInk(value) {
  try {
    return normalizeDrawing(value).strokes.length > 0;
  } catch {
    return false;
  }
}

const clamp = (n) => Math.min(1, Math.max(0, n));
const round = (n) => Math.round(n * 100000) / 100000;
const clone = (drawing) => ({
  version: 1,
  width: drawing.width,
  height: drawing.height,
  strokes: drawing.strokes.map((stroke) =>
    stroke.map((point) => ({ ...point })),
  ),
});

// Trim a preview copy only. Keep the horizontal scale of the notebook so
// short answers and the surrounding example remain readable together.
function trimPreview(drawing) {
  if (!drawing.strokes.length) return drawing;
  let min = 1,
    max = 0;
  for (const stroke of drawing.strokes) {
    for (const point of stroke) {
      min = Math.min(min, point.y);
      max = Math.max(max, point.y);
    }
  }
  const { width, height } = drawing;
  const padding = width * 0.04;
  const size = Math.min(
    height,
    Math.max(
      Math.ceil(width / 8),
      Math.ceil((max - min) * height + 2 * padding),
    ),
  );
  const offset = Math.min(
    height - size,
    Math.max(0, ((min + max) * height - size) / 2),
  );
  for (const stroke of drawing.strokes) {
    for (const point of stroke) point.y = (point.y * height - offset) / size;
  }
  drawing.height = size;
  return drawing;
}

/**
 * Mount a local vector writing surface, or a read-only rendering of an answer.
 * Coordinates are normalized; the original aspect ratio is always preserved.
 * Call destroy before removing the canvas to release observers and listeners.
 */
export function mountHandwriting(
  canvas,
  {
    drawing: initial = emptyDrawing(),
    onChange,
    onCommit,
    onPen = () => {},
    allowTouch = true,
    onLimit = () => {},
    readOnly = false,
    trimMargins = false,
    disabled: initialDisabled = false,
  } = {},
) {
  const win = canvas.ownerDocument.defaultView;
  const context = canvas.getContext("2d");
  if (!context || !win) throw Error("この端末では手書き入力を利用できません。");
  const prepare = (value) => {
    const copy = normalizeDrawing(value);
    return readOnly && trimMargins ? trimPreview(copy) : copy;
  };
  let drawing = prepare(initial);
  let points = drawing.strokes.reduce((n, stroke) => n + stroke.length, 0);
  let disabled = !!initialDisabled;
  let active = null;
  let frame = 0;
  let erasing = false;
  let painted = null;
  const past = [],
    future = [];
  // Finished strokes are immutable. History only copies references to them.
  function snapshot() {
    return { ...drawing, strokes: drawing.strokes.slice() };
  }
  // Restored drafts do not have a tool history. Each existing stroke
  // remains individually undoable after pause, resume or a page reload.
  if (!readOnly) {
    for (let i = 0; i < drawing.strokes.length; i++)
      past.push({ ...drawing, strokes: drawing.strokes.slice(0, i) });
  }
  function restore(value) {
    drawing = value;
    points = drawing.strokes.reduce((sum, stroke) => sum + stroke.length, 0);
    painted = null;
  }
  function commit(before) {
    past.push(before);
    if (past.length > MAX_STROKES) past.shift();
    future.length = 0;
    onCommit?.(clone(drawing));
  }
  function travel(from, to) {
    if (readOnly || disabled || destroyed) return;
    stop();
    if (!from.length) return;
    to.push(snapshot());
    restore(from.pop());
    changed();
    onCommit?.(clone(drawing));
  }

  let destroyed = false;
  let notifiedLimit = false;
  const removers = [];
  const originalTouchAction = canvas.style.touchAction;
  const originalAspectRatio = canvas.style.aspectRatio;
  canvas.style.touchAction = readOnly ? "auto" : "none";
  if (readOnly)
    canvas.style.aspectRatio = `${drawing.width} / ${drawing.height}`;

  function listen(target, event, callback, options) {
    target.addEventListener(event, callback, options);
    removers.push(() => target.removeEventListener(event, callback, options));
  }

  function bounds() {
    const rect = canvas.getBoundingClientRect();
    const scale = Math.min(
      rect.width / drawing.width,
      rect.height / drawing.height,
    );
    return {
      rect,
      scale,
      left: (rect.width - drawing.width * scale) / 2,
      top: (rect.height - drawing.height * scale) / 2,
    };
  }

  function fitEmptySurface() {
    if (readOnly || drawing.strokes.length) return;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    drawing.width = 1000;
    drawing.height = Math.max(
      125,
      Math.min(4000, Math.round((1000 * rect.height) / rect.width)),
    );
  }

  function render() {
    frame = 0;
    if (destroyed) return;
    fitEmptySurface();
    const { rect, scale, left, top } = bounds();
    if (!rect.width || !rect.height || !Number.isFinite(scale)) return;
    const ratio = Math.min(3, Math.max(1, win.devicePixelRatio || 1));
    const width = Math.max(1, Math.min(8192, Math.round(rect.width * ratio)));
    const height = Math.max(1, Math.min(8192, Math.round(rect.height * ratio)));
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    context.setTransform(width / rect.width, 0, 0, height / rect.height, 0, 0);
    const transform = [width, height, scale, left, top].join("/");
    const incremental = painted?.transform === transform;
    if (!incremental) context.clearRect(0, 0, rect.width, rect.height);
    context.strokeStyle = context.fillStyle =
      win.getComputedStyle(canvas).color;
    context.lineCap = "round";
    context.lineJoin = "round";
    const position = (p) => ({
      x: left + p.x * drawing.width * scale,
      y: top + p.y * drawing.height * scale,
    });
    const thickness = (pressure) =>
      drawing.width * 0.004 * (0.35 + pressure) * scale;
    // Only paint the tail added since the last animation frame.
    const first = incremental ? Math.max(0, painted.count - 1) : 0;
    for (let index = first; index < drawing.strokes.length; index++) {
      const stroke = drawing.strokes[index];
      const drawn = incremental && index < painted.count ? painted.length : 0;
      if (!drawn) {
        const start = position(stroke[0]);
        context.beginPath();
        context.arc(
          start.x,
          start.y,
          thickness(stroke[0].p) / 2,
          0,
          Math.PI * 2,
        );
        context.fill();
      }
      for (let i = Math.max(1, drawn); i < stroke.length; i++) {
        const from = position(stroke[i - 1]);
        const to = position(stroke[i]);
        context.lineWidth = thickness((stroke[i - 1].p + stroke[i].p) / 2);
        context.beginPath();
        context.moveTo(from.x, from.y);
        context.lineTo(to.x, to.y);
        context.stroke();
      }
    }
    painted = {
      transform,
      count: drawing.strokes.length,
      length: drawing.strokes.at(-1)?.length || 0,
    };
  }

  function repaint() {
    painted = null;
    schedule();
  }
  function schedule() {
    if (!frame && !destroyed) frame = win.requestAnimationFrame(render);
  }

  function changed() {
    schedule();
    onChange?.(clone(drawing));
  }

  function limit(kind) {
    if (!notifiedLimit) {
      notifiedLimit = true;
      onLimit({ kind, maximum: kind === "strokes" ? MAX_STROKES : MAX_POINTS });
    }
  }

  function stop() {
    if (!active) return;
    const { id, before, dirty } = active;
    active = null;
    if (dirty) commit(before);
    try {
      if (canvas.hasPointerCapture?.(id)) canvas.releasePointerCapture(id);
    } catch {
      // Safari may release capture before dispatching pointercancel.
    }
  }

  function eventPoint(event, { rect, scale, left, top }, allowOutside = true) {
    if (!rect.width || !rect.height || !scale) return null;
    const x = (event.clientX - rect.left - left) / (drawing.width * scale);
    const y = (event.clientY - rect.top - top) / (drawing.height * scale);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    if (!allowOutside && (x < 0 || x > 1 || y < 0 || y > 1)) return null;
    const previous = active?.last;
    const pressure = event.pressure > 0 ? event.pressure : (previous?.p ?? 0.5);
    return {
      x: round(clamp(x)),
      y: round(clamp(y)),
      p: round(clamp(pressure)),
    };
  }

  // After rotation keep the old ink undistorted, but allow the whole new sheet
  // to be used. Only change the stored coordinates when writing resumes.
  function fitSheet() {
    fitEmptySurface();
    const { rect, left, top, scale } = bounds();
    if (!scale || (left < 1 && top < 1)) return;
    const height = Math.round((1000 * rect.height) / rect.width);
    if (height < 125 || height > 4000) return;
    drawing = {
      ...drawing,
      width: 1000,
      height,
      strokes: drawing.strokes.map((stroke) =>
        stroke.map(({ x, y, p }) => ({
          x: round(clamp((left + x * drawing.width * scale) / rect.width)),
          y: round(clamp((top + y * drawing.height * scale) / rect.height)),
          p,
        })),
      ),
    };
    painted = null;
  }
  function erase(from, to, box) {
    const w = drawing.width * box.scale,
      h = drawing.height * box.scale;
    const intersects = hitsEraser(from, to, w, h);
    const keep = drawing.strokes.filter((stroke) => {
      for (let i = 0; i < stroke.length; i++) {
        if (intersects(stroke[i - 1] || stroke[i], stroke[i])) {
          points -= stroke.length;
          return false;
        }
      }
      return true;
    });
    if (keep.length === drawing.strokes.length) return false;
    drawing.strokes = keep;
    painted = null;
    return true;
  }

  function down(event) {
    if (readOnly || disabled || event.button !== 0 || event.isPrimary === false)
      return;
    if (event.pointerType === "touch" && !allowTouch) {
      event.preventDefault();
      return;
    }
    if (active) {
      if (event.pointerType !== "pen" || active.type === "pen") return;
      // Discard an unfinished palm contact without putting it in undo history.
      restore(active.before);
      active.dirty = false;
      stop();
      changed();
    }
    event.preventDefault();
    if (event.pointerType === "pen") onPen();
    notifiedLimit = false;
    if (!erasing && drawing.strokes.length >= MAX_STROKES)
      return limit("strokes");
    if (!erasing && points >= MAX_POINTS) return limit("points");
    const before = snapshot();
    if (!erasing) fitSheet();
    const box = bounds();
    const point = eventPoint(event, box, false);
    if (!point) return;
    active = {
      id: event.pointerId,
      type: event.pointerType,
      before,
      last: point,
    };
    if (erasing) active.dirty = erase(point, point, box);
    else {
      active.stroke = [point];
      drawing.strokes.push(active.stroke);
      points++;
      active.dirty = true;
    }
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch {
      // Window listeners also finish strokes when pointer capture is unavailable.
    }
    changed();
  }

  function append(event) {
    if (!active || disabled || event.pointerId !== active.id) return;
    event.preventDefault();
    let events;
    try {
      events = event.getCoalescedEvents?.();
    } catch {
      // Older Safari implementations may expose but not support this method.
    }
    if (!events?.length) events = [event];
    const box = bounds();
    let updated = false;
    for (const sample of events) {
      const point = eventPoint(sample, box);
      if (!point) continue;
      const previous = active.last;
      if (point.x === previous.x && point.y === previous.y) continue;
      active.last = point;
      if (erasing) {
        if (erase(previous, point, box)) updated = true;
        continue;
      }
      if (points >= MAX_POINTS) {
        limit("points");
        break;
      }
      active.stroke.push(point);
      points++;
      updated = true;
    }
    if (updated) {
      active.dirty = true;
      changed();
    }
  }

  function up(event) {
    if (event.pointerId !== active?.id) return;
    append(event);
    stop();
  }

  if (!readOnly) {
    listen(canvas, "pointerdown", down, { passive: false });
    listen(win, "pointermove", append, { passive: false });
    listen(win, "pointerup", up, { passive: false });
    listen(win, "pointercancel", (event) => {
      if (event.pointerId === active?.id) stop();
    });
    listen(canvas, "lostpointercapture", (event) => {
      if (event.pointerId === active?.id) stop();
    });
    listen(win, "blur", stop);
    listen(canvas.ownerDocument, "visibilitychange", () => {
      if (canvas.ownerDocument.hidden) stop();
    });
  }
  const observer = win.ResizeObserver ? new win.ResizeObserver(repaint) : null;
  if (observer) observer.observe(canvas);
  // A time change repaints the ink without changing stored strokes or ending input.
  listen(win, "duo-scene-change", repaint);
  listen(win, "resize", repaint);
  repaint();

  return {
    getDrawing: () => clone(drawing),
    setDrawing(value) {
      if (destroyed) return;
      const next = prepare(value);
      stop();
      restore(next);
      past.length = future.length = 0;
      if (readOnly)
        canvas.style.aspectRatio = `${drawing.width} / ${drawing.height}`;
      changed();
    },
    setDisabled(value) {
      disabled = !!value;
      if (disabled) stop();
    },
    canUndo: () => past.length > 0,
    canRedo: () => future.length > 0,
    undo: () => travel(past, future),
    redo: () => travel(future, past),
    setEraser(value) {
      stop();
      erasing = !!value;
    },
    setAllowTouch(value) {
      if (!value && active?.type === "touch") stop();
      allowTouch = !!value;
    },
    clear() {
      if (readOnly || disabled || destroyed) return;
      stop();
      if (!points) return;
      const before = snapshot();
      restore(emptyDrawing());
      notifiedLimit = false;
      changed();
      commit(before);
    },
    destroy() {
      if (active) active.dirty = false;
      stop();
      destroyed = true;
      if (frame) win.cancelAnimationFrame(frame);
      observer?.disconnect();
      removers.forEach((remove) => remove());
      canvas.style.touchAction = originalTouchAction;
      canvas.style.aspectRatio = originalAspectRatio;
    },
  };
}

// A stroke is erased if a segment crosses the swept 12 CSS pixel radius,
// including taps, dots and fast movements with widely spaced samples.
function hitsEraser(a, b, width, height) {
  const x = a.x * width,
    y = a.y * height;
  const dx = b.x * width - x,
    dy = b.y * height - y;
  const near = (px, py, vx, vy) => {
    const length = vx * vx + vy * vy;
    const t = length ? clamp((px * vx + py * vy) / length) : 0;
    return (px - t * vx) ** 2 + (py - t * vy) ** 2 <= 144;
  };
  return (c, d) => {
    const cx = c.x * width - x,
      cy = c.y * height - y;
    const ex = d.x * width - x,
      ey = d.y * height - y;
    if (
      Math.max(cx, ex) < Math.min(0, dx) - 12 ||
      Math.min(cx, ex) > Math.max(0, dx) + 12 ||
      Math.max(cy, ey) < Math.min(0, dy) - 12 ||
      Math.min(cy, ey) > Math.max(0, dy) + 12
    )
      return false;
    const vx = ex - cx,
      vy = ey - cy;
    const det = dx * vy - dy * vx;
    if (det) {
      const t = (cx * vy - cy * vx) / det;
      const u = (cx * dy - cy * dx) / det;
      if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return true;
    }
    return (
      near(cx, cy, dx, dy) ||
      near(ex, ey, dx, dy) ||
      near(-cx, -cy, vx, vy) ||
      near(dx - cx, dy - cy, vx, vy)
    );
  };
}
