import { useCallback, useEffect, useRef, useState } from "react";
import { errorText } from "../../shared/api";
import { minSec } from "../../shared/format";
import { bars, heardSpeech, joinPieces, pieceEnd } from "./live";
import { loudness, SHOUT_RMS, shoutPoints, spoken } from "./shout";
import { MAX_RECORDING_MS, modelReady, onModelProgress, record, SLICE, transcribe, warmUp, type Recording } from "./speech";
import { reportError } from "../../shared/problems";

export type VoiceState =
  | { step: "idle" }
  | { step: "starting" }
  | { step: "listening"; since: number; level: number; download?: Download }
  | { step: "writing"; download?: Download };

/** Yelling adds heat at most this often, so one long yell isn't a hundred sparks. */
const SHOUT_EVERY_MS = 160;
/** Held longer than this, the mic button is push-to-talk: letting go stops it. */
const HOLD_MS = 350;
/** Shorter than this is a misclick, not an order. */
const MIN_SECONDS = 0.4;
const RING_GAIN = 4;
/** How often the words so far are written down again while the boss talks. */
const LIVE_EVERY_MS = 500;
/** At least this much new speech, in seconds, before the words so far are read again. */
const LIVE_NEW_S = 0.6;
/** The level in the window's state (the ring, YELLING) changes at most this often; the meter draws itself. */
const LEVEL_EVERY_MS = 80;

type Download = { loaded: number; total: number };

/** Why the microphone wouldn't start, in words the boss can act on. */
function micError(error: unknown): string {
  const name = error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") return "Sweatshop isn't allowed to use the microphone. Allow it in your system's privacy settings, then try again.";
  if (name === "NotFoundError") return "No microphone found.";
  return `Couldn't start the microphone: ${errorText(error)}`;
}

function modelText(download: Download): string {
  if (!download.total) return "Getting the voice model…";
  return `Getting the voice model… ${Math.round((100 * download.loaded) / download.total)}% of ${Math.round(download.total / 1e6)} MB`;
}

/**
 * What has been written down so far: finished pieces, kept, and the piece being spoken, read
 * again as it grows (see live.ts).
 */
type Live = {
  pieces: string[];
  /** The slice the piece being spoken starts at. */
  from: number;
  /** Its words so far, and the slice they were read up to. */
  partial: string;
  readTo: number;
  /** A reading under way; stopping waits for it. */
  busy?: Promise<void>;
};

const clean = (text: string) => spoken(text, false);

/**
 * Voice orders for the message box: listen, show the level, turn yelling into heat, and write
 * the words into the box as the boss talks, with Whisper, finishing once they stop.
 */
export function useVoice(opts: {
  /** In capitals when the boss yelled most of it. */
  shoutCaps: boolean;
  /**
   * The words heard so far, each time they change; `final` once the recording is done. Each call
   * replaces the last one's words, and an empty final means nothing was caught.
   */
  onWords: (text: string, final: boolean, shouted: boolean) => void;
  onShout: (points: number) => void;
  onToast: (text: string) => void;
}) {
  const [state, setState] = useState<VoiceState>({ step: "idle" });
  const rec = useRef<Recording | undefined>(undefined);
  const live = useRef<Live | undefined>(undefined);
  const lastShout = useRef(0);
  const lastLevel = useRef(0);
  const timer = useRef<number | undefined>(undefined);
  const ticker = useRef<number | undefined>(undefined);
  const unlistenModel = useRef<(() => void) | undefined>(undefined);
  const latest = useRef(opts);
  latest.current = opts;

  const words = (l: Live, r: Recording, final: boolean, last = l.partial) => {
    const { shouted } = loudness(r.levels);
    latest.current.onWords(spoken(joinPieces([...l.pieces, last]), shouted && latest.current.shoutCaps), final, shouted);
  };

  /** Reads the piece being spoken again, or finishes it at a pause; one reading at a time. */
  const tick = useCallback(() => {
    const r = rec.current;
    const l = live.current;
    if (!r || !l || l.busy || !modelReady()) return;
    const perSecond = r.rate / SLICE;
    const end = r.levels.length;
    const cut = pieceEnd(r.levels, l.from, perSecond);
    const to = cut ?? end;
    if (cut === undefined && (to - l.readTo < LIVE_NEW_S * perSecond || !heardSpeech(r.levels, l.readTo, to))) return;
    const from = l.from;
    l.busy = (async () => {
      const text = heardSpeech(r.levels, from, to) ? clean(await transcribe(await r.take(from, to))) : "";
      if (live.current !== l) return;
      if (cut !== undefined) {
        l.pieces.push(text);
        l.from = cut;
        l.partial = "";
      } else l.partial = text;
      l.readTo = to;
      words(l, r, false);
    })()
      // A preview that fails is only a preview: the final reading says what went wrong.
      .catch(() => {})
      .finally(() => (l.busy = undefined));
  }, []);

  const endTimers = () => {
    window.clearTimeout(timer.current);
    window.clearInterval(ticker.current);
    unlistenModel.current?.();
    unlistenModel.current = undefined;
  };

  const stop = useCallback(async () => {
    const recording = rec.current;
    const l = live.current;
    if (!recording || !l) return;
    rec.current = undefined;
    endTimers();
    const download = modelReady() ? undefined : { loaded: 0, total: 0 };
    setState({ step: "writing", download });
    const unlisten = onModelProgress((loaded, total) => setState({ step: "writing", download: { loaded, total } }));
    try {
      const { levels, seconds } = recording.stop();
      if (seconds < MIN_SECONDS) return latest.current.onWords("", true, false);
      await l.busy;
      const end = levels.length;
      // What was already read is kept; only what came after it is read now.
      const last = l.readTo >= end || !heardSpeech(levels, l.readTo, end) ? l.partial : heardSpeech(levels, l.from, end) ? clean(await transcribe(await recording.take(l.from, end))) : "";
      words(l, recording, true, last);
      if (!joinPieces([...l.pieces, last])) latest.current.onToast("Didn't catch any words. Try again a bit closer to the mic.");
    } catch (error) {
      latest.current.onWords(spoken(joinPieces([...l.pieces, l.partial]), false), true, false);
      reportError("Couldn't write that down", error);
    } finally {
      live.current = undefined;
      unlisten();
      setState({ step: "idle" });
    }
  }, []);

  const start = useCallback(async () => {
    if (rec.current) return;
    setState({ step: "starting" });
    // The model loads while the boss talks, so the words can show up as they come.
    warmUp();
    try {
      const since = Date.now();
      rec.current = await record((level) => {
        const now = Date.now();
        if (now - lastLevel.current >= LEVEL_EVERY_MS) {
          lastLevel.current = now;
          setState((s) => (s.step === "listening" ? { ...s, level } : s));
        }
        const points = shoutPoints(level);
        if (points && now - lastShout.current >= SHOUT_EVERY_MS) {
          lastShout.current = now;
          latest.current.onShout(points);
        }
      });
      live.current = { pieces: [], from: 0, partial: "", readTo: 0 };
      setState({ step: "listening", since, level: 0, download: modelReady() ? undefined : { loaded: 0, total: 0 } });
      unlistenModel.current = onModelProgress((loaded, total) =>
        setState((s) => (s.step === "listening" ? { ...s, download: loaded >= total ? undefined : { loaded, total } } : s)),
      );
      ticker.current = window.setInterval(() => {
        if (modelReady()) setState((s) => (s.step === "listening" && s.download ? { ...s, download: undefined } : s));
        tick();
      }, LIVE_EVERY_MS);
      timer.current = window.setTimeout(() => void stop(), MAX_RECORDING_MS);
    } catch (error) {
      setState({ step: "idle" });
      reportError(micError(error), error);
    }
  }, [stop, tick]);

  const toggle = useCallback(() => {
    if (rec.current) void stop();
    else if (state.step === "idle") void start();
  }, [start, stop, state.step]);

  // Switching projects or closing the box drops a recording rather than sending it somewhere else.
  useEffect(
    () => () => {
      endTimers();
      rec.current?.cancel();
      rec.current = undefined;
      live.current = undefined;
    },
    [],
  );

  /** The levels heard so far, for the meter; undefined when it isn't listening. */
  const levels = useCallback(() => rec.current?.levels, []);

  return { state, start, stop, toggle, levels };
}

/** The mic button: click to start and stop, or hold it and let go to send the words to the box. */
export function MicButton({ voice, keyLabel }: { voice: ReturnType<typeof useVoice>; keyLabel: string }) {
  const { state } = voice;
  /** When the press that started the mic began, for push-to-talk. */
  const pressedAt = useRef(0);
  /** The press landed on a mic that was already on: its click stops it. */
  const stopOnClick = useRef(false);
  const listening = state.step === "listening";
  const writing = state.step === "writing";
  const label = listening ? `Stop and write it down (${keyLabel})` : `Talk an order (${keyLabel}, or hold the button)`;
  const ring = listening ? Math.min(1, state.level * RING_GAIN) : 0;
  return (
    <button
      type="button"
      className={`mic-btn${listening ? " on" : ""}${writing || state.step === "starting" ? " busy" : ""}`}
      aria-pressed={listening}
      aria-label={label}
      title={label}
      disabled={writing}
      style={{ ["--lvl" as string]: ring.toFixed(2) }}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        if (listening) {
          stopOnClick.current = true;
          return;
        }
        pressedAt.current = Date.now();
        void voice.start();
      }}
      onPointerUp={() => {
        const held = pressedAt.current > 0 && Date.now() - pressedAt.current >= HOLD_MS;
        pressedAt.current = 0;
        if (held) void voice.stop();
      }}
      onPointerCancel={() => (pressedAt.current = 0)}
      onClick={() => {
        if (!stopOnClick.current) return;
        stopOnClick.current = false;
        void voice.stop();
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          voice.toggle();
        }
      }}
    >
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="9" y="3" width="6" height="11" rx="3" />
        <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
      </svg>
    </button>
  );
}

/** Bars in the meter, and slices of audio (about 20 ms each) per bar: about two seconds across. */
const BARS = 28;
const PER_BAR = 3;
const BAR_W = 2;
const BAR_GAP = 2;
const METER_H = 18;

/** How tall a level draws, 0 to 1: talking fills about half, a yell all of it. */
const barHeight = (level: number) => Math.min(1, Math.sqrt(level / (SHOUT_RMS * 1.5)));

/**
 * The sound the mic hears, as bars moving right to left, so the boss sees it working. It draws
 * itself every frame from the recording's levels rather than redrawing the message box.
 */
function Meter({ levels }: { levels: () => readonly number[] | undefined }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = canvas.current;
    const g = el?.getContext("2d");
    if (!el || !g) return;
    const scale = window.devicePixelRatio || 1;
    const width = BARS * (BAR_W + BAR_GAP) - BAR_GAP;
    el.width = Math.round(width * scale);
    el.height = Math.round(METER_H * scale);
    g.scale(scale, scale);
    const style = getComputedStyle(el);
    const ink = style.color;
    const loud = style.getPropertyValue("--loud").trim() || "#ff2a1f";
    let frame = 0;
    const draw = () => {
      const all = levels() ?? [];
      g.clearRect(0, 0, width, METER_H);
      bars(all, BARS, PER_BAR).forEach((level, i) => {
        const h = Math.max(2, barHeight(level) * METER_H);
        g.fillStyle = level >= SHOUT_RMS ? loud : ink;
        g.fillRect(i * (BAR_W + BAR_GAP), (METER_H - h) / 2, BAR_W, h);
      });
      frame = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(frame);
  }, [levels]);
  return <canvas ref={canvas} className="voice-meter" style={{ width: BARS * (BAR_W + BAR_GAP) - BAR_GAP, height: METER_H }} aria-hidden="true" />;
}

/** What the voice is doing, next to the box's buttons: the sound it hears and for how long. */
export function VoiceStatus({ state, now, levels }: { state: VoiceState; now: number; levels: () => readonly number[] | undefined }) {
  if (state.step === "listening") {
    const loud = state.level >= SHOUT_RMS;
    return (
      <span className={`voice-on${loud ? " loud" : ""}`} role="status" title={state.download ? modelText(state.download) : undefined}>
        <span className="voice-dot" />
        <Meter levels={levels} />
        <span className="voice-time">{loud ? "YELLING" : state.download ? "Listening · getting the voice model" : "Listening"} {minSec(now - state.since)}</span>
      </span>
    );
  }
  if (state.step === "writing")
    return (
      <span className="voice-on" role="status">
        {state.download ? modelText(state.download) : "Finishing…"}
      </span>
    );
  return null;
}
