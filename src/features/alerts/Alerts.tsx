import type { ReactNode } from "react";
import type { Alert } from "./notify";
import type { ToastSpot } from "../../shared/types";
import { BotPortrait } from "../bots/BotPortrait";

const KIND_COLOR: Record<Alert["kind"], string> = { done: "#6FD6A8", needs: "#FF3D3D", question: "#FF3D3D", bot: "#F5C542" };
const KIND_WORD: Record<Alert["kind"], string> = { done: "Done", needs: "Needs you", question: "Needs you", bot: "Bot message" };

/**
 * Cards for projects and bots the boss isn't looking at, where the boss put them; a click goes
 * there. An achievement card, when one is showing, sits in the same stack.
 */
export function Alerts({ alerts, spot, top, onOpen, onDismiss }: { alerts: Alert[]; spot: ToastSpot; top?: ReactNode; onOpen: (a: Alert) => void; onDismiss: (id: string) => void }) {
  if (!alerts.length && !top) return null;
  return (
    <div className={`alerts spot-${spot}`} role="status" aria-live="polite">
      {top}
      {alerts.map((a) => (
        <div key={a.id} className={`alert msgin kind-${a.kind}`} style={{ ["--kind" as string]: KIND_COLOR[a.kind] }}>
          {a.look ? <BotPortrait look={a.look} size={36} /> : <span className="alert-dot" aria-hidden />}
          <button type="button" className="alert-main" onClick={() => onOpen(a)}>
            <span className="tiny strong alert-kind">{KIND_WORD[a.kind]}</span>
            <span className="strong ellipsis">{a.title}</span>
            <span className="small dim alert-body">{a.body}</span>
            {a.kind === "needs" || a.kind === "question" ? <span className="alert-open">Open</span> : null}
          </button>
          <button type="button" className="close" aria-label="Dismiss" onClick={() => onDismiss(a.id)}>
            ×
          </button>
        </div>
      ))}
    </div>
  );
}
