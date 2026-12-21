import type { ReactNode } from "react";
import type { AlertKind } from "../alerts/notify";
import { Stroke } from "../../shared/ui/Icons";

export const PLUS = "M12 5v14M5 12h14";

/** The head of a sidebar list: what it lists and how many, with its actions on the right. */
export function SideHead({ title, count, children }: { title: string; count?: number; children?: ReactNode }) {
  return (
    <div className="side-top">
      <span className="side-head-title">{title}</span>
      {count ? <span className="side-head-n">{count}</span> : null}
      <span className="grow" />
      {children}
    </div>
  );
}

/** The add button in a list's head: a short word, with the whole action as its name. */
export function NewButton({ label, title, onClick, children }: { label: string; title?: string; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className="side-new" aria-label={label} title={title ?? label} onClick={onClick}>
      <Stroke d={PLUS} size={13} width={2.4} />
      {children}
    </button>
  );
}

/** A group in a sidebar list; with no `head`, it shows no heading. */
export function SideSection({ label, head, count, children }: { label: string; head?: ReactNode; count: number; children: ReactNode }) {
  return (
    <section className="side-group" aria-label={label}>
      {head && (
        <h2 className="side-group-head">
          {head}
          <span className="mono">{count}</span>
        </h2>
      )}
      {children}
    </section>
  );
}

export function UnreadDot({ kind, label }: { kind?: AlertKind; label: string }) {
  return <span className={`unread-dot${kind === "needs" ? " needs" : ""}`} aria-label={label} />;
}

