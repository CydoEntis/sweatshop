import { useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { keysPerSecond, levelForAnger, SLAM_FROM, typingAnger } from "../lib/anger";
import { burst, prefersReducedMotion } from "../lib/fx";
import { LEVELS, rageify, seededPick } from "../lib/rage";
import type { Provider, RageLevel } from "../lib/types";

export const SWARM_LIMITS: Record<Provider, { min: number; max: number }> = {
  // Claude Code splits one prompt across its own subagents.
  claude: { min: 2, max: 32 },
  // ChatGPT swarms by sending the same prompt as separate paid requests, so the cap is lower.
  chatgpt: { min: 2, max: 8 },
};

/** Only the last few seconds of key presses matter for speed. */
const KEY_LOG_SIZE = 40;
const SLAM_MS = 90;
const AUTO_NOTE_MS = 2200;

export type Orders = {
  text: string;
  swarm?: number;
  megaCook: boolean;
  seed: number;
  /** How angry the typing was when the order went out, 0 to 1. */
  anger: number;
  peakKps: number;
  capsLock: boolean;
};

type Props = {
  provider: Provider;
  level: RageLevel;
  onLevel: (level: RageLevel) => void;
  autoDial: boolean;
  onAutoDial: (on: boolean) => void;
  heat: number;
  working: boolean;
  onSend: (orders: Orders) => void;
  onShutUp: () => void;
  /** Each key typed in anger, with how angry, so the floor can heat up while you type. */
  onAngryKey: (anger: number) => void;
};

const newSeed = () => Math.floor(Math.random() * 1_000_000);

function Pill({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className={`pill-toggle${on ? " on" : ""}`} aria-pressed={on} onClick={onClick}>
      {children}
    </button>
  );
}

export function Composer(props: Props) {
  const { provider, level, onLevel, working, onSend, onShutUp } = props;
  const [text, setText] = useState("");
  const [swarmOn, setSwarmOn] = useState(false);
  const [swarmCount, setSwarmCount] = useState(4);
  const [megaCook, setMegaCook] = useState(false);
  const [preview, setPreview] = useState(false);
  const [seed, setSeed] = useState(newSeed);
  const [capsLock, setCapsLock] = useState(false);
  const [autoNote, setAutoNote] = useState<string>();

  const box = useRef<HTMLDivElement>(null);
  const pressed = useRef<number[]>([]);
  const peakKps = useRef(0);
  const capsUsed = useRef(false);
  const anger = useRef(0);
  const noteTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const calmMotion = useMemo(prefersReducedMotion, []);

  const limits = SWARM_LIMITS[provider];
  const count = Math.min(limits.max, Math.max(limits.min, swarmCount || limits.min));
  const swarm = swarmOn ? count : undefined;
  const info = LEVELS[level] ?? LEVELS[0]!;
  const previewText = useMemo(
    () => rageify(text || "(your words go here)", level, { provider, swarm, megaCook }, seededPick(seed)),
    [text, level, provider, swarm, megaCook, seed],
  );

  const canSend = text.trim().length > 0 && !working;
  const send = () => {
    if (!canSend) return;
    onSend({ text, swarm, megaCook, seed, anger: anger.current, peakKps: peakKps.current, capsLock: capsUsed.current });
    setText("");
    setSeed(newSeed());
    pressed.current = [];
    peakKps.current = 0;
    capsUsed.current = false;
    anger.current = 0;
  };

  /** The composer jumps under the keystroke, harder the angrier the typing (and when a key is held). */
  const slam = (strength: number) => {
    const el = box.current;
    if (!el || calmMotion || typeof el.animate !== "function") return;
    const push = strength * 6;
    el.animate(
      [
        { transform: `translate(${(Math.random() - 0.5) * push}px, ${push * 0.6}px) scale(${1 - strength * 0.006})` },
        { transform: "none" },
      ],
      { duration: SLAM_MS, easing: "ease-out" },
    );
    if (strength > 0.45) burst("sparks", Math.round(2 + strength * 6));
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      send();
      return;
    }
    const caps = e.getModifierState("CapsLock");
    if (caps !== capsLock) setCapsLock(caps);
    if (e.key.length !== 1 && e.key !== "Backspace") return;

    const now = performance.now();
    pressed.current = [...pressed.current.slice(-KEY_LOG_SIZE), now];
    const kps = keysPerSecond(pressed.current, now);
    peakKps.current = Math.max(peakKps.current, kps);
    capsUsed.current ||= caps && e.key.length === 1;
    const next = typingAnger({ text: text + (e.key.length === 1 ? e.key : ""), kps, capsLock: caps });
    anger.current = next;

    if (next >= SLAM_FROM || e.repeat) {
      slam(Math.min(1, next + (e.repeat ? 0.4 : 0)));
      props.onAngryKey(next);
    }
    if (props.autoDial) {
      const deserved = levelForAnger(next);
      if (deserved > level) {
        onLevel(deserved);
        setAutoNote(`Anger detected. Dial up to ${LEVELS[deserved]?.name}.`);
        clearTimeout(noteTimer.current);
        noteTimer.current = setTimeout(() => setAutoNote(undefined), AUTO_NOTE_MS);
      }
    }
  };

  return (
    <div className="dock">
      <div ref={box} className={`composer level-${level}`}>
        <span className="heat-strip" style={{ width: `${props.heat}%` }} aria-hidden />
        {preview && (
          <pre className="preview" aria-label="What gets sent">
            {previewText}
          </pre>
        )}
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKeyDown}
          onKeyUp={(e) => setCapsLock(e.getModifierState("CapsLock"))}
          placeholder={provider === "claude" ? "What gets built next?" : "What needs answering?"}
          rows={2}
          aria-label="Your orders"
        />
        <div className="bar">
          <div className="dial">
            <input
              type="range"
              min={0}
              max={3}
              step={1}
              value={level}
              onChange={(e) => onLevel(Number(e.target.value) as RageLevel)}
              aria-label="Rage level"
              aria-valuetext={info.name}
            />
            <span className="dial-name">{info.name}</span>
          </div>
          <Pill on={props.autoDial} onClick={() => props.onAutoDial(!props.autoDial)}>
            Auto dial
          </Pill>
          <Pill on={swarmOn} onClick={() => setSwarmOn(!swarmOn)}>
            Swarm{swarmOn && ` ×${count}`}
          </Pill>
          {swarmOn && (
            <input
              className="swarm-size"
              type="number"
              min={limits.min}
              max={limits.max}
              value={count}
              onChange={(e) => setSwarmCount(Number(e.target.value))}
              aria-label="Swarm size"
            />
          )}
          <Pill on={megaCook} onClick={() => setMegaCook(!megaCook)}>
            Mega cook
          </Pill>
          <Pill on={preview} onClick={() => setPreview(!preview)}>
            Preview
          </Pill>
          <span className="grow" />
          {working ? (
            <button type="button" className="stop" onClick={onShutUp}>
              {level >= 2 ? "Shut up" : "Stop"}
            </button>
          ) : (
            <button type="button" className={`send level-${level}`} onClick={send} disabled={!canSend}>
              {info.send}
            </button>
          )}
        </div>
      </div>
      <p className="dock-hint">
        {autoNote ? (
          <span className="auto-note">{autoNote}</span>
        ) : capsLock ? (
          <span className="caps-note">Caps Lock is on: cruise control for rage.</span>
        ) : (
          <>{info.blurb} Enter sends, Shift+Enter adds a line.</>
        )}
      </p>
    </div>
  );
}
