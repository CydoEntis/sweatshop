import { useCallback, useEffect, useRef, useState } from "react";
import { errorText } from "../lib/api";
import { loudness, shoutPoints, spoken } from "../lib/shout";
import { MAX_RECORDING_MS, modelReady, onModelProgress, record, transcribe, warmUp, type Recording } from "../lib/voice";

export type VoiceState =
  | { step: "idle" }
  | { step: "starting" }
  | { step: "listening"; since: number; level: number }
  | { step: "writing"; download?: { loaded: number; total: number } };

/** Yelling adds heat at most this often, so one long yell isn't a hundred sparks. */
const SHOUT_EVERY_MS = 160;
/** Held longer than this, the mic button is push-to-talk: letting go stops it. */
const HOLD_MS = 350;
/** Shorter than this is a misclick, not an order. */
const MIN_SECONDS = 0.4;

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
      latest.current.onToast(`Couldn't write that down: ${errorText(error)}`);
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
      const denied = error instanceof DOMException && (error.name === "NotAllowedError" || error.name === "SecurityError");
      const missing = error instanceof DOMException && error.name === "NotFoundError";
      latest.current.onToast(
        denied
          ? "Sweatshop isn't allowed to use the microphone. Allow it in your system's privacy settings, then try again."
          : missing
            ? "No microphone found."
            : `Couldn't start the microphone: ${errorText(error)}`,
      );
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
  const ring = listening ? Math.min(1, state.level * 4) : 0;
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
    const s = Math.max(0, Math.floor((now - state.since) / 1000));
    return (
      <span className={`voice-on${state.level >= 0.2 ? " loud" : ""}`} role="status">
        <span className="voice-dot" />
        {state.level >= 0.2 ? "YELLING" : "Listening"} {Math.floor(s / 60)}:{String(s % 60).padStart(2, "0")}
      </span>
    );
  }
  if (state.step === "writing") {
    const d = state.download;
    const text = d && d.total ? `Getting the voice model… ${Math.round((100 * d.loaded) / d.total)}% of ${Math.round(d.total / 1e6)} MB` : d ? "Getting the voice model…" : "Writing it down…";
    return (
      <span className="voice-on" role="status">
        {text}
      </span>
    );
  }
  return null;
}
