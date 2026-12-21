import type { ReactNode } from "react";

/** A titled list of choices in a sidebar section, each with an optional count or action word. */
export function SideList({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="side-list" aria-label={title}>
      <h2 className="side-list-head">{title}</h2>
      {children}
    </section>
  );
}

export function SideItem({
  on,
  icon,
  label,
  sub,
  subTone,
  count,
  tone,
  action,
  onClick,
}: {
  on?: boolean;
  icon?: ReactNode;
  label: string;
  sub?: string;
  /** Copper when the line under it is a problem to fix. */
  subTone?: "copper";
  count?: number;
  tone?: "red" | "copper" | "amber";
  action?: string;
  onClick: () => void;
}) {
  return (
    <button type="button" className={`side-item${on ? " on" : ""}`} aria-pressed={on} onClick={onClick}>
      {icon}
      <span className="col grow minw0">
        <span className="ellipsis">{label}</span>
        {sub && <span className={`tiny mono ellipsis ${subTone === "copper" ? "side-item-off" : "dim"}`}>{sub}</span>}
      </span>
      {action ? <span className="side-item-action">{action}</span> : count !== undefined && <span className={`side-item-count${tone ? ` ${tone}` : ""}`}>{count}</span>}
    </button>
  );
}
