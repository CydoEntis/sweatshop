/**
 * Voice orders: the microphone while the mic button is on, and the Whisper worker that turns the
 * recording into text.
 */

import { rms } from "./shout";
import type { FromWorker, ToWorker } from "./whisper.worker";

/** Whisper listens at 16 kHz, in mono. */
const WHISPER_RATE = 16_000;
/** Samples per slice the level meter and shout detector see (about 20 ms). */
export const SLICE = 1024;
/** A recording stops itself after this long. */
export const MAX_RECORDING_MS = 120_000;

export type Recording = {
  /** The microphone's sample rate: `rate / SLICE` slices a second. */
  rate: number;
  /** The level of every slice heard so far, growing while it listens. */
  levels: number[];
  /** The speech from slice `from` up to slice `to`, at 16 kHz for Whisper. Works after `stop` too. */
  take: (from: number, to: number) => Promise<Float32Array>;
  /** Stops listening; what was heard stays readable with `take`. */
  stop: () => { levels: number[]; seconds: number };
  cancel: () => void;
};

/** Starts listening. `onLevel` gets each slice's loudness, for the meter and the heat. */
export async function record(onLevel: (level: number) => void): Promise<Recording> {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error("this window can't reach a microphone");
  // The microphone's automatic gain would flatten a yell into talking, so it stays off.
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: false } });
  const ctx = new AudioContext();
  const source = ctx.createMediaStreamSource(stream);
  // ScriptProcessor is old but runs in every webview Sweatshop ships on; it hands over raw samples.
  const node = ctx.createScriptProcessor(SLICE, 1, 1);
  const chunks: Float32Array[] = [];
  const levels: number[] = [];
  node.onaudioprocess = (e) => {
    const slice = new Float32Array(e.inputBuffer.getChannelData(0));
    chunks.push(slice);
    const level = rms(slice);
    levels.push(level);
    onLevel(level);
  };
  source.connect(node);
  node.connect(ctx.destination);
  const rate = ctx.sampleRate;
  let open = true;
  const close = () => {
    if (!open) return;
    open = false;
    node.onaudioprocess = null;
    node.disconnect();
    source.disconnect();
    for (const track of stream.getTracks()) track.stop();
    void ctx.close();
  };
  return {
    rate,
    levels,
    take: (from, to) => resample(concat(chunks.slice(from, to)), rate),
    cancel: close,
    stop() {
      close();
      return { levels, seconds: (levels.length * SLICE) / rate };
    },
  };
}

function concat(chunks: Float32Array[]): Float32Array {
  const all = new Float32Array(chunks.reduce((n, c) => n + c.length, 0));
  let at = 0;
  for (const c of chunks) {
    all.set(c, at);
    at += c.length;
  }
  return all;
}

async function resample(samples: Float32Array, rate: number): Promise<Float32Array> {
  if (rate === WHISPER_RATE || samples.length === 0) return samples;
  const out = new OfflineAudioContext(1, Math.ceil((samples.length * WHISPER_RATE) / rate), WHISPER_RATE);
  const buffer = out.createBuffer(1, samples.length, rate);
  buffer.copyToChannel(samples as Float32Array<ArrayBuffer>, 0);
  const player = out.createBufferSource();
  player.buffer = buffer;
  player.connect(out.destination);
  player.start();
  return (await out.startRendering()).getChannelData(0);
}

// ——— The Whisper worker ———

type Waiting = { resolve: (text: string) => void; reject: (error: Error) => void };
let worker: Worker | undefined;
let nextId = 1;
const waiting = new Map<number, Waiting>();
const progressListeners = new Set<(loaded: number, total: number) => void>();
let ready = false;

function settle(id: number, end: (w: Waiting) => void) {
  const w = waiting.get(id);
  waiting.delete(id);
  if (w) end(w);
}

/** A failure that isn't about one recording fails every recording waiting. */
const failAll = (message: string) => {
  for (const id of [...waiting.keys()]) settle(id, (w) => w.reject(new Error(message)));
};

function onWorkerMessage(m: FromWorker) {
  if (m.type === "progress") for (const f of progressListeners) f(m.loaded, m.total);
  else if (m.type === "ready") ready = true;
  else if (m.type === "text") settle(m.id, (w) => w.resolve(m.text));
  else if (m.id != null) settle(m.id, (w) => w.reject(new Error(m.message)));
  else failAll(m.message);
}

function theWorker(): Worker {
  if (worker) return worker;
  const w = new Worker(new URL("./whisper.worker.ts", import.meta.url), { type: "module" });
  w.onmessage = (event: MessageEvent<FromWorker>) => onWorkerMessage(event.data);
  w.onerror = (event) => {
    failAll(event.message || "the speech model stopped");
    worker = undefined;
  };
  worker = w;
  return w;
}

/** How long the speech model stays in memory after it was last asked for something. */
export const MODEL_IDLE_MS = 3 * 60_000;
let idleTimer: ReturnType<typeof setTimeout> | undefined;

/** Lets the worker go, and with it the model's few hundred megabytes. The next recording loads it again. */
function release() {
  idleTimer = undefined;
  if (waiting.size > 0) return keepAwhile();
  worker?.terminate();
  worker = undefined;
  ready = false;
}

function keepAwhile() {
  clearTimeout(idleTimer);
  idleTimer = setTimeout(release, MODEL_IDLE_MS);
}

const send = (message: ToWorker, transfer: Transferable[] = []) => {
  keepAwhile();
  theWorker().postMessage(message, transfer);
};

/** Starts getting the model ready, so it's there by the time the boss stops talking. */
export function warmUp() {
  if (!ready) send({ type: "load" });
}

/** Whether the model is loaded (after its first download, loading is quick). */
export const modelReady = () => ready;

/** Download progress of the model, while it's being fetched. Returns a function that stops listening. */
export function onModelProgress(f: (loaded: number, total: number) => void): () => void {
  progressListeners.add(f);
  return () => progressListeners.delete(f);
}

/** The text of a recording at 16 kHz. */
export function transcribe(audio: Float32Array): Promise<string> {
  const id = nextId++;
  return new Promise((resolve, reject) => {
    waiting.set(id, { resolve, reject });
    send({ type: "transcribe", id, audio }, [audio.buffer]);
  });
}
