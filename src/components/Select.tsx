import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { ICON, Stroke } from "./Icons";

const TICK = "M5 12.5l4.5 4.5L19 7";

export type SelectOption<T extends string | number> = { value: T; name: string; desc?: string; style?: CSSProperties; extra?: ReactNode };

/** A dropdown: the picked option on a button, the rest in a list under it. Each option can be drawn as it would look. */
export function Select<T extends string | number>({ value, options, label, disabled, onChange }: { value: T; options: SelectOption<T>[]; label: string; disabled?: boolean; onChange: (value: T) => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  const current = options.find((o) => o.value === value) ?? options[0];
  useEffect(() => {
    if (!open) return;
    const shut = (e: PointerEvent) => {
      if (!(e.target instanceof Node) || !box.current?.contains(e.target)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      setOpen(false);
    };
    window.addEventListener("pointerdown", shut);
    window.addEventListener("keydown", esc, true);
    return () => {
      window.removeEventListener("pointerdown", shut);
      window.removeEventListener("keydown", esc, true);
    };
  }, [open]);
  return (
    <span className="select" ref={box}>
      <button type="button" className={`select-btn${open ? " open" : ""}`} aria-haspopup="listbox" aria-expanded={open} aria-label={`${label}: ${current?.name ?? ""}`} disabled={disabled} onClick={() => setOpen(!open)}>
        <span className="ellipsis" style={current?.style}>
          {current?.name}
        </span>
        <Stroke d={ICON.down} size={11} width={2.6} />
      </button>
      {open && (
        <div className="pop-menu select-list" role="listbox" aria-label={label}>
          {options.map((o) => (
            <button
              key={o.value}
              type="button"
              role="option"
              aria-selected={o.value === value}
              className={`select-opt${o.value === value ? " on" : ""}`}
              onClick={() => {
                onChange(o.value);
                setOpen(false);
              }}
            >
              <span className="col gap2 grow minw0">
                <span className="row gap8">
                  <span style={o.style}>{o.name}</span>
                  {o.extra}
                </span>
                {o.desc && <span className="tiny dim">{o.desc}</span>}
              </span>
              {o.value === value && <Stroke d={TICK} size={14} width={2.4} />}
            </button>
          ))}
        </div>
      )}
    </span>
  );
}
