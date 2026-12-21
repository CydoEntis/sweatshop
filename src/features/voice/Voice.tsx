import { useCallback, useEffect, useRef, useState } from "react";
import { errorText } from "../../shared/api";
import { minSec } from "../../shared/format";
import { loudness, SHOUT_RMS, shoutPoints, spoken } from "./shout";
import { MAX_RECORDING_MS, modelReady, onModelProgress, record, transcribe, warmUp, type Recording } from "./speech";
import { reportError } from "../../shared/problems";

export type VoiceState =
  | { step: "idle" }
  | { step: "starting" }
  | { step: "listening"; since: number; level: number }
  | { step: "writing"; download?: Download };

/** Yelling adds heat at most this often, so one long yell isn't a hundred sparks. */
const SHOUT_EVERY_MS = 160;
/** Held longer than this, the mic button is push-to-talk: letting go stops it. */
const HOLD_MS = 350;
/** Shorter than this is a misclick, not an order. */
const MIN_SECONDS = 0.4;
const RING_GAIN = 4;

type Download = { loaded: number; total: number };

/** Why the microphone wouldn't start, in words the boss can act on. */
function micError(error: unknown): string {
  const name = error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") return "Sweatshop isn't allowed to use the microphone. Allow it in your system's privacy settings, then try again.";
  if (name === "NotFoundError") return "No microphone found.";
  return `Couldn't start the microphone: ${errorText(error)}`;
}

function writingText(download: Download | undefined): string {
  if (!download) return "Writing it down…";
  if (!download.total) return "Getting the voice model…";
  return `Getting the voice model… ${Math.round((100 * download.loaded) / download.total)}% of ${Math.round(download.total / 1e6)} MB`;
}

/**
 * Voice orders for the message box: listen, show the level, turn yelling into heat, and hand
 * the words back once Whisper has written them down.
 */
export function useVoice(opts: {
  /** In capitals when the boss yelled most of it. */
  shoutCaps: boolean;
  onText: (text: string, shouted: boolean) => void;
  onShout: (points: number) => void;
  onToast: (text: string) => void;
}) {
  const [state, setState] = useState<VoiceState>({ step: "idle" });
  const rec = useRef<Recording | undefined>(undefined);
  const lastShout = useRef(0);
  const timer = useRef<number | undefined>(undefined);
  const latest = useRef(opts);
  latest.current = opts;

  const stop = useCallback(async () => {
    const recording = rec.current;
    if (!recording) return;
    rec.current = undefined;
    window.clearTimeout(timer.current);
    const download = modelReady() ? undefined : { loaded: 0, total: 0 };
    setState({ step: "writing", download });
    const unlisten = onModelProgress((loaded, total) => setState({ step: "writing", download: { loaded, total } }));
    try {
      const { audio, levels, seconds } = await recording.stop();
      if (seconds < MIN_SECONDS) return;
      const { shouted } = loudness(levels);
      const text = spoken(await transcribe(audio), shouted && latest.current.shoutCaps);
      if (text) latest.current.onText(text, shouted);
      else latest.current.onToast("Didn't catch any words. Try again a bit closer to the mic.");
    } catch (error) {
      reportError("Couldn't write that down", error);
    } finally {
      unlisten();
      setState({ step: "idle" });
    }
  }, []);

  const start = useCallback(async () => {
    if (rec.current) return;
    setState({ step: "starting" });
    // The model loads while the boss talks, so the wait after is only the writing down.
    warmUp();
    try {
      const since = Date.now();
      rec.current = await record((level) => {
        setState((s) => (s.step === "listening" ? { ...s, level } : s));
        const points = shoutPoints(level);
        const now = Date.now();
        if (points && now - lastShout.current >= SHOUT_EVERY_MS) {
          lastShout.current = now;
          latest.current.onShout(points);
        }
      });
      setState({ step: "listening", since, level: 0 });
      timer.current = window.setTimeout(() => void stop(), MAX_RECORDING_MS);
    } catch (error) {
      setState({ step: "idle" });
      reportError(micError(error), error);
    }
  }, [stop]);

  const toggle = useCallback(() => {
    if (rec.current) void stop();
    else if (state.step === "idle") void start();
  }, [start, stop, state.step]);

  // Switching projects or closing the box drops a recording rather than sending it somewhere else.
  useEffect(
    () => () => {
      window.clearTimeout(timer.current);
      rec.current?.cancel();
      rec.current = undefined;
    },
    [],
  );

  return { state, start, stop, toggle };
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

/** What the voice is doing, in words, next to the box's buttons. */
export function VoiceStatus({ state, now }: { state: VoiceState; now: number }) {
  if (state.step === "listening") {
    const loud = state.level >= SHOUT_RMS;
    return (
      <span className={`voice-on${loud ? " loud" : ""}`} role="status">
        <span className="voice-dot" />
        {loud ? "YELLING" : "Listening"} {minSec(now - state.since)}
      </span>
    );
  }
  if (state.step === "writing")
    return (
      <span className="voice-on" role="status">
        {writingText(state.download)}
      </span>
    );
  return null;
}
