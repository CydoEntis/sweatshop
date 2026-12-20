import type { ReactNode } from "react";
import type { AlertKind } from "../alerts/notify";
import { Stroke } from "../../shared/ui/Icons";

export const PLUS = "M12 5v14M5 12h14";

/** The big button at the top of a sidebar tab. */
export function NewButton({ title, onClick, children }: { title?: string; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className="side-new" title={title} onClick={onClick}>
      <Stroke d={PLUS} size={14} width={2.2} />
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

