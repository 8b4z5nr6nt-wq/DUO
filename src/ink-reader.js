// Reuse the model during study, release its memory when the notebook is idle.
// One visible question at a time. A late reply cannot grade a later question.
let worker,
  idle,
  pending,
  serial = 0;
function release() {
  clearTimeout(idle);
  worker?.terminate();
  worker = null;
  pending?.resolve({ unavailable: true });
  pending = null;
}
function hold() {
  clearTimeout(idle);
  idle = setTimeout(release, 120000);
}
export function prepareInkReader() {
  hold();
  if (worker) return;
  try {
    const current = new Worker(new URL("./ink-worker.js", import.meta.url), {
      type: "module",
    });
    worker = current;
    current.onerror = (error) => {
      if (current !== worker) return;
      error.preventDefault();
      release();
    };
    current.onmessage = ({ data }) => {
      if (current !== worker || data.id !== pending?.id) return;
      if (data.unavailable) return release();
      pending.resolve(data);
      pending = null;
      hold();
    };
    current.postMessage({ prepare: true });
  } catch {
    release();
  }
}
export function readInk(drawing, englishSentence = false) {
  prepareInkReader();
  if (!worker) return Promise.resolve({ unavailable: true });
  pending?.resolve({ unavailable: true });
  return new Promise((resolve) => {
    const id = ++serial;
    pending = { id, resolve };
    clearTimeout(idle);
    idle = setTimeout(release, 30000);
    try {
      worker.postMessage({ id, drawing, englishSentence });
    } catch {
      release();
    }
  });
}
