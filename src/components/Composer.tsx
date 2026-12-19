import { useMemo, useState } from "react";
import { LEVELS, rageify, seededPick } from "../lib/rage";
import type { Provider, RageLevel } from "../lib/types";

export const SWARM_LIMITS: Record<Provider, { min: number; max: number }> = {
  // Claude Code splits one prompt across its own subagents.
  claude: { min: 2, max: 32 },
  // ChatGPT swarms by sending the same prompt as separate paid requests, so the cap is lower.
  chatgpt: { min: 2, max: 8 },
};

export type Orders = { text: string; swarm?: number; megaCook: boolean; seed: number };

type Props = {
  provider: Provider;
  level: RageLevel;
  onLevel: (level: RageLevel) => void;
  working: boolean;
  onSend: (orders: Orders) => void;
  onShutUp: () => void;
};

const newSeed = () => Math.floor(Math.random() * 1_000_000);

export function Composer({ provider, level, onLevel, working, onSend, onShutUp }: Props) {
  const [text, setText] = useState("");
  const [swarmOn, setSwarmOn] = useState(false);
  const [swarmCount, setSwarmCount] = useState(4);
  const [megaCook, setMegaCook] = useState(false);
  const [preview, setPreview] = useState(false);
  const [seed, setSeed] = useState(newSeed);

  const limits = SWARM_LIMITS[provider];
  const count = Math.min(limits.max, Math.max(limits.min, swarmCount));
  const swarm = swarmOn ? count : undefined;
  const info = LEVELS[level] ?? LEVELS[0]!;
  const previewText = useMemo(
    () => rageify(text || "…", level, { provider, swarm, megaCook }, seededPick(seed)),
    [text, level, provider, swarm, megaCook, seed],
  );

  const canSend = text.trim().length > 0 && !working;
  const send = () => {
    if (!canSend) return;
    onSend({ text, swarm, megaCook, seed });
    setText("");
    setSeed(newSeed());
  };

  return (
    <div className={`composer level-${level}`}>
      <div className="composer-controls">
        <div className="rage-dial" role="radiogroup" aria-label="Rage level">
          {LEVELS.map((l, i) => (
            <button
              key={l.name}
              type="button"
              role="radio"
              aria-checked={level === i}
              className={`rage-step level-${i}${level === i ? " on" : ""}`}
              onClick={() => onLevel(i as RageLevel)}
            >
              {l.name}
            </button>
          ))}
        </div>
        <span className="muted small rage-blurb">{info.blurb}</span>
        <div className="toggles">
          <label className={`toggle${swarmOn ? " on" : ""}`}>
            <input type="checkbox" checked={swarmOn} onChange={(e) => setSwarmOn(e.target.checked)} />
            SWARM
          </label>
          {swarmOn && (
            <label className="swarm-count">
              ×
              <input
                type="number"
                min={limits.min}
                max={limits.max}
                value={count}
                onChange={(e) => setSwarmCount(Number(e.target.value))}
                aria-label="Swarm size"
              />
            </label>
          )}
          <label className={`toggle${megaCook ? " on" : ""}`}>
            <input type="checkbox" checked={megaCook} onChange={(e) => setMegaCook(e.target.checked)} />
            MEGA COOK
          </label>
          <label className={`toggle${preview ? " on" : ""}`}>
            <input type="checkbox" checked={preview} onChange={(e) => setPreview(e.target.checked)} />
            Preview
          </label>
        </div>
      </div>
      {preview && <pre className="preview">{previewText}</pre>}
      <div className="composer-row">
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              send();
            }
          }}
          placeholder={
            provider === "claude" ? "What does the code floor build next?" : "What does the chat desk answer next?"
          }
          rows={3}
          aria-label="Your orders"
        />
        <div className="composer-actions">
          {working && (
            <button type="button" className="btn shutup" onClick={onShutUp}>
              {level >= 2 ? "SHUT UP" : "Stop"}
            </button>
          )}
          <button type="button" className={`btn send level-${level}`} onClick={send} disabled={!canSend}>
            {info.send}
          </button>
        </div>
      </div>
      <p className="muted small hint">Enter sends · Shift+Enter for a new line</p>
    </div>
  );
}
