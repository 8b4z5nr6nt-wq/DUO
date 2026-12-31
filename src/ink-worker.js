import { env, InferenceSession, Tensor } from "onnxruntime-web/wasm";
import wasm from "onnxruntime-web/ort-wasm-simd-threaded.wasm?url";
import weights from "pdfmarkdown-ppocrv5-models/recognition/PP-OCRv5_mobile_rec_infer.onnx?url";
import chars from "pdfmarkdown-ppocrv5-models/recognition/ppocrv5_dict.txt?raw";
import {
  englishRuns,
  writingLines,
  rasterizeLine,
  decodeLine,
} from "./ink-recognition.js";

const dictionary = ["", ...chars.split(/\r?\n/).filter(Boolean)];
env.wasm.numThreads = 1;
env.wasm.proxy = false;
env.wasm.wasmPaths = { wasm: new URL(wasm, self.location.href).href };

let model;
function load() {
  model ??= InferenceSession.create(new URL(weights, self.location.href).href, {
    executionProviders: ["wasm"],
    graphOptimizationLevel: "all",
    enableCpuMemArena: false,
  });
  return model;
}
async function readRun(session, line, variant) {
  const { data, width } = rasterizeLine(line, variant);
  const input = new Tensor("float32", data, [1, 3, 48, width]);
  let output;
  try {
    output = (await session.run({ [session.inputNames[0]]: input }))[
      session.outputNames[0]
    ];
    if (output.dims.at(-1) !== dictionary.length)
      throw Error("辞書と文字認識モデルが一致しません");
    return decodeLine(output.data, dictionary, true);
  } finally {
    output?.dispose();
    input.dispose();
  }
}

async function recognize(drawing, englishSentence) {
  const lines = writingLines(drawing);
  if (
    !lines.length ||
    lines.length > 12 ||
    lines.some((l) => !l.height || l.width > l.height * 55)
  )
    return null;
  const session = await load();
  const readings = [];
  for (const line of lines) {
    const a = await readRun(session, line, 0);
    const b = await readRun(session, line, 1);
    const candidates = [a, b];
    if (
      a.text !== b.text ||
      Math.max(a.min, b.min) < 0.65 ||
      Math.min(a.mean, b.mean) < 0.83
    ) {
      const c = await readRun(session, line, 2);
      candidates.push(c);
      // A more upright, thinner view helps separate joined lowercase letters.
      // Only add work for disputed English lines, keeping the other readings.
      if (
        englishSentence &&
        line.width >= 3 * line.height &&
        (a.text !== c.text || b.text !== c.text || c.min < 0.55)
      )
        candidates.push(await readRun(session, line, 3));
      const runs = englishSentence ? englishRuns(line) : [line];
      if (
        runs.length > 1 &&
        (a.text !== c.text || b.text !== c.text || c.mean < 0.9)
      ) {
        // Retain the original readings. A blank crop must never disappear.
        const parts = [];
        for (const run of runs) parts.push(await readRun(session, run, 0));
        if (parts.every((r) => r.text)) {
          candidates.push({
            text: parts.map((r) => r.text).join(" "),
            confidence: parts.every((r) => r.confidence)
              ? parts.flatMap((r, i) =>
                  i ? [1, ...r.confidence] : r.confidence,
                )
              : undefined,
            mean:
              parts.reduce((sum, r) => sum + r.mean * r.text.length, 0) /
              parts.reduce((sum, r) => sum + r.text.length, 0),
            min: Math.min(...parts.map((r) => r.min)),
          });
        }
      }
    }
    readings.push(candidates);
  }
  return readings;
}

self.onmessage = async ({
  data: { id, drawing, prepare, englishSentence },
}) => {
  try {
    if (prepare) {
      await load();
      return;
    }
    const lines = await recognize(drawing, englishSentence);
    self.postMessage({ id, lines });
  } catch {
    model = null;
    if (!prepare) self.postMessage({ id, unavailable: true });
  }
};
