import type { ReactNode } from "react";

/**
 * One choice in a dropdown: a title and what it does, with its own settings under it once picked.
 * With `keep`, those settings stay shown (dimmed) when it isn't picked, so picking a choice never
 * shifts the menu; using a dimmed control picks its choice.
 */
export function OptRow({ on, title, desc, disabled, keep, onPick, children }: { on: boolean; title: string; desc?: string; disabled?: boolean; keep?: boolean; onPick: () => void; children?: ReactNode }) {
  const pickIfIdle = () => !on && onPick();
  return (
    <div className={`opt-row${on ? " on" : ""}`}>
      <button type="button" role="radio" aria-checked={on} disabled={disabled} className="opt-pick" onClick={onPick}>
        <span className="opt-dot" aria-hidden />
        <span className="col gap2 minw0">
          <span className="strong">{title}</span>
          {desc && <span className="dim small">{desc}</span>}
        </span>
      </button>
      {children && (on || keep) && (
        <div className={`opt-more${on ? "" : " idle"}`} onPointerDownCapture={pickIfIdle} onFocusCapture={pickIfIdle}>
          {children}
        </div>
      )}
    </div>
  );
}
