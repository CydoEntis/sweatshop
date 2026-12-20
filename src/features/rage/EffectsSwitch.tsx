import { useRef, useState } from "react";
import type { EffectsLevel } from "../../shared/types";
import { useClickAway } from "../../shared/ui/useClickAway";
import { OptRow } from "../composer/OptRow";
import { EFFECT_LEVELS } from "./effects";

/** The effects level in the title bar: four bars and its name, a click away from the other levels. */
export function EffectsSwitch({ level, onLevel }: { level: EffectsLevel; onLevel: (level: EffectsLevel) => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  useClickAway(open, box, () => setOpen(false), { escape: true });
  const step = Math.max(
    0,
    EFFECT_LEVELS.findIndex((l) => l.id === level),
  );
  const name = EFFECT_LEVELS[step]?.name ?? level;
  return (
    <span className="fx-switch-box" ref={box}>
      <button type="button" className={`fx-switch lv${step}`} aria-haspopup="menu" aria-expanded={open} title={`Effects: ${name}`} onClick={() => setOpen((o) => !o)}>
        <span className="fx-switch-bars" aria-hidden>
          {[1, 2, 3, 4].map((n) => (
            <i key={n} className={n <= step ? "on" : ""} />
          ))}
        </span>
        <span className="fx-switch-name">{name}</span>
      </button>
      {open && (
        <div className="pop-menu fx-switch-menu" role="menu" aria-label="Effects">
          <span className="menu-label">Effects</span>
          {EFFECT_LEVELS.map((l) => (
            <OptRow
              key={l.id}
              on={l.id === level}
              title={l.name}
              desc={l.desc}
              onPick={() => {
                onLevel(l.id);
                setOpen(false);
              }}
            />
          ))}
          <span className="tiny dim fx-switch-note">Rage scores the same at every level; only what you see changes.</span>
        </div>
      )}
    </span>
  );
}
