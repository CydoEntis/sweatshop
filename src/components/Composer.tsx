import { useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { keysPerSecond, SLAM_FROM, typingAnger } from "../lib/anger";
import { burst, prefersReducedMotion } from "../lib/fx";
import { LEVELS, rageify, seededPick } from "../lib/rage";
import type { RageLevel } from "../lib/types";

/** How many helpers a swarm order may ask the foreman to hire. Both agents cap how many run at once. */
export const SWARM_LIMITS = { min: 2, max: 16 };

/** Only the last few seconds of key presses matter for speed. */
const KEY_LOG_SIZE = 40;
const SLAM_MS = 90;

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
  /** Decided by the heat, not by the user: rage harder to climb. */
  level: RageLevel;
  heat: number;
  working: boolean;
  onSend: (orders: Orders) => void;
  onShutUp: () => void;
  /** Each key typed in anger, with how angry, so the floor can heat up while you type. */
  onAngryKey: (anger: number) => void;
};

const newSeed = () => Math.floor(Math.random() * 1_000_000);

function Pill({ on, onClick, title, children }: { on: boolean; onClick: () => void; title?: string; children: ReactNode }) {
  return (
    <button type="button" className={`pill-toggle${on ? " on" : ""}`} aria-pressed={on} onClick={onClick} title={title}>
      {children}
    </button>
  );
}

export function Composer(props: Props) {
  const { level, working, onSend, onShutUp } = props;
  const [text, setText] = useState("");
  const [swarmOn, setSwarmOn] = useState(false);
  const [swarmCount, setSwarmCount] = useState(4);
  const [megaCook, setMegaCook] = useState(false);
  const [preview, setPreview] = useState(false);
  const [seed, setSeed] = useState(newSeed);
  const [capsLock, setCapsLock] = useState(false);

  const box = useRef<HTMLDivElement>(null);
  const pressed = useRef<number[]>([]);
  const peakKps = useRef(0);
  const capsUsed = useRef(false);
  const anger = useRef(0);
  const calmMotion = useMemo(prefersReducedMotion, []);

  const limits = SWARM_LIMITS;
  const count = Math.min(limits.max, Math.max(limits.min, swarmCount || limits.min));
  const swarm = swarmOn ? count : undefined;
  const info = LEVELS[level] ?? LEVELS[0]!;
  const previewText = useMemo(
    () => rageify(text || "(your words go here)", level, { swarm, megaCook }, seededPick(seed)),
    [text, level, swarm, megaCook, seed],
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
  };

  return (
    <div className="dock">
      <div ref={box} className={`composer level-${level}`}>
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
          placeholder="Tell the foreman what gets built next"
          rows={2}
          aria-label="Your orders"
        />
        <div className="bar">
          <div
            className="meter"
            role="meter"
            aria-label="Rage level"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(props.heat)}
            aria-valuetext={info.name}
            title="Type harder, shout more, send faster: the heat decides your rage level."
          >
            <span className="meter-name">{info.name}</span>
            <span className="meter-cells">
              {LEVELS.map((l, i) => (
                <span key={l.name} className={`cell${i <= level ? " lit" : ""}`}>
                  <span style={{ width: `${Math.min(100, Math.max(0, (props.heat - i * 25) * 4))}%` }} />
                </span>
              ))}
            </span>
          </div>
          <Pill on={swarmOn} onClick={() => setSwarmOn(!swarmOn)} title="Order the foreman to hire a crew and split the job">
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
              {info.stop}
            </button>
          ) : (
            <button type="button" className={`send level-${level}`} onClick={send} disabled={!canSend}>
              {info.send}
            </button>
          )}
        </div>
      </div>
      <p className="dock-hint">
        {capsLock ? (
          <span className="caps-note">Caps Lock is on: cruise control for rage.</span>
        ) : (
          <>
            {info.blurb} {level < 3 ? "Rage harder to climb." : "Maximum rage."} Enter sends.
          </>
        )}
      </p>
    </div>
  );
}
