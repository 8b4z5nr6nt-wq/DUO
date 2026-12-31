import { env, InferenceSession, Tensor } from "onnxruntime-web/wasm";
import wasm from "onnxruntime-web/ort-wasm-simd-threaded.wasm?url";
import weights from "pdfmarkdown-ppocrv5-models/recognition/PP-OCRv5_mobile_rec_infer.onnx?url";
import chars from "pdfmarkdown-ppocrv5-models/recognition/ppocrv5_dict.txt?raw";
import { writingLines, rasterizeLine, decodeLine } from "./ink-recognition.js";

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
async function recognize(drawing) {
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
    const candidates = [];
    for (const variant of [0, 1, 2]) {
      if (variant === 2) {
        const [a, b] = candidates;
        if (
          a.text === b.text &&
          Math.max(a.min, b.min) >= 0.65 &&
          Math.min(a.mean, b.mean) >= 0.83
        )
          break;
      }
      const { data, width } = rasterizeLine(line, variant);
      const input = new Tensor("float32", data, [1, 3, 48, width]);
      const output = (await session.run({ [session.inputNames[0]]: input }))[
        session.outputNames[0]
      ];
      try {
        if (output.dims.at(-1) !== dictionary.length)
          throw Error("辞書と文字認識モデルが一致しません");
        candidates.push(decodeLine(output.data, dictionary));
      } finally {
        output.dispose();
        input.dispose();
      }
    }
    readings.push(candidates);
  }
  return readings;
}

self.onmessage = async ({ data: { id, drawing, prepare } }) => {
  try {
    if (prepare) {
      await load();
      return;
    }
    const lines = await recognize(drawing);
    self.postMessage({ id, lines });
  } catch {
    model = null;
    if (!prepare) self.postMessage({ id, unavailable: true });
  }
};
