import { env, pipeline } from "./assets/vendor/transformers.min.js";

// Only packaged files are allowed; article text never leaves this worker.
env.allowLocalModels = true;
env.allowRemoteModels = false;
env.useBrowserCache = false;
env.localModelPath = new URL("./assets/models/", import.meta.url).href;
env.backends.onnx.wasm.wasmPaths = new URL("./assets/vendor/", import.meta.url).href;
env.backends.onnx.wasm.numThreads = 1;

let detectorPromise;
self.onmessage = async ({ data }) => {
  if (data?.type !== "detect" || typeof data.text !== "string") return;
  try {
    detectorPromise ??= pipeline("text-classification", "fakespot", { dtype: "q8" });
    const detector = await detectorPromise;
    const output = await detector(data.text, { top_k: null });
    const scores = Array.isArray(output[0]) ? output[0] : output;
    const aiScore = scores.find((item) => item.label.toLowerCase() === "ai")?.score;
    if (!Number.isFinite(aiScore)) throw new Error("Invalid detector output");
    self.postMessage({ id: data.id, ok: true, score: aiScore });
  } catch (error) {
    detectorPromise = null;
    self.postMessage({ id: data.id, ok: false, error: error instanceof Error ? error.message : "Detection failed" });
  }
};
