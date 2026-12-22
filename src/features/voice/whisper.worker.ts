/// <reference lib="webworker" />
/**
 * Turns recorded speech into text with Whisper, on this computer, off the window's thread. The
 * model is downloaded from Hugging Face the first time and kept in the webview's cache.
 */

import { env, pipeline, type AutomaticSpeechRecognitionPipeline } from "@huggingface/transformers";
// The runtime's WebAssembly ships inside the app, never from a CDN.
import ortWasm from "onnxruntime-web/ort-wasm-simd-threaded.wasm?url";

const MODEL = "onnx-community/whisper-base";
/** Pinned, so the weights can't change under the app between downloads. */
const REVISION = "27a07b4b52b3a4c5886134bb4320e93e1a4bbc7c";

env.allowLocalModels = false;
env.useWasmCache = false;
if (env.backends.onnx.wasm) {
  env.backends.onnx.wasm.wasmPaths = { wasm: ortWasm };
  // More threads need a cross-origin-isolated page, which the app's window isn't.
  env.backends.onnx.wasm.numThreads = 1;
}

export type ToWorker = { type: "load" } | { type: "transcribe"; id: number; audio: Float32Array };
export type FromWorker =
  | { type: "progress"; loaded: number; total: number }
  | { type: "ready" }
  | { type: "text"; id: number; text: string }
  | { type: "error"; id?: number; message: string };

const post = (message: FromWorker) => self.postMessage(message);
const files = new Map<string, { loaded: number; total: number }>();
let model: Promise<AutomaticSpeechRecognitionPipeline> | undefined;

/** The model's files together, since each downloads on its own. */
function overall(): { loaded: number; total: number } {
  let loaded = 0;
  let total = 0;
  for (const f of files.values()) {
    loaded += f.loaded;
    total += f.total;
  }
  return { loaded, total };
}

function load(): Promise<AutomaticSpeechRecognitionPipeline> {
  model ??= pipeline("automatic-speech-recognition", MODEL, {
    revision: REVISION,
    device: "wasm",
    dtype: { encoder_model: "q8", decoder_model_merged: "q8" },
    progress_callback: (p: { status: string; file?: string; loaded?: number; total?: number }) => {
      if (p.status !== "progress" || !p.file || !p.total) return;
      files.set(p.file, { loaded: p.loaded ?? 0, total: p.total });
      post({ type: "progress", ...overall() });
    },
  }).then(
    (asr) => {
      post({ type: "ready" });
      return asr as AutomaticSpeechRecognitionPipeline;
    },
    (error: unknown) => {
      // A failed download can be tried again on the next recording.
      model = undefined;
      throw error;
    },
  );
  return model;
}

/** One recording at a time: the live preview asks often, and the model can't run two at once. */
let queue: Promise<void> = Promise.resolve();

async function handle(message: ToWorker) {
  try {
    if (message.type === "load") {
      await load();
      return;
    }
    const asr = await load();
    const out = await asr(message.audio, { chunk_length_s: 30, stride_length_s: 5 });
    const text = (Array.isArray(out) ? out.map((o) => o.text).join(" ") : out.text) ?? "";
    post({ type: "text", id: message.id, text });
  } catch (error) {
    post({ type: "error", id: message.type === "transcribe" ? message.id : undefined, message: error instanceof Error ? error.message : String(error) });
  }
}

self.onmessage = (event: MessageEvent<ToWorker>) => {
  const message = event.data;
  // Loading is shared and safe to start at once; writing down waits its turn.
  if (message.type === "load") void handle(message);
  else queue = queue.then(() => handle(message));
};
