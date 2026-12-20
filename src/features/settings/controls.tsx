import type { ReactNode } from "react";
import type { Settings } from "../../shared/types";

/** What a settings tab needs to read and change the settings. */
export type Edit = { settings: Settings; onChange: (s: Settings) => void };

/** An on/off switch. */
export function Switch({ on, label, disabled, onChange }: { on: boolean; label: string; disabled?: boolean; onChange: () => void }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} className={`switch${on ? " on" : ""}`} onClick={onChange} />;
}

/** One setting: a title and a line of explanation, with its control on the right. */
export function Row({ title, desc, danger, children }: { title: string; desc?: string; danger?: boolean; children?: ReactNode }) {
  return (
    <div className={`set-row${danger ? " danger" : ""}`}>
      <span className="col gap2 grow">
        <span className="strong">{title}</span>
        {desc && <span className="small dim">{desc}</span>}
      </span>
      {children}
    </div>
  );
}

export const Label = ({ children }: { children: ReactNode }) => <h4 className="set-label">{children}</h4>;

/** A row of buttons where exactly one is picked. */
export function Seg<T extends string | number>({ label, value, options, wide, onPick }: { label: string; value: T; options: readonly { id: T; name: string }[]; wide?: boolean; onPick: (id: T) => void }) {
  return (
    <div className={`seg${wide ? " seg-wide" : ""}`} role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={o.id} type="button" role="radio" aria-checked={value === o.id} className={value === o.id ? "on" : ""} onClick={() => onPick(o.id)}>
          {o.name}
        </button>
      ))}
    </div>
  );
}
