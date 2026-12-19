import type { Alert } from "../lib/notify";

const KIND_COLOR: Record<Alert["kind"], string> = { done: "#6FD6A8", needs: "#FF3D3D", question: "#F5C542" };
const KIND_WORD: Record<Alert["kind"], string> = { done: "Done", needs: "Needs you", question: "Question" };

/** Cards in the corner for projects and bots the boss isn't looking at; a click goes there. */
export function Alerts({ alerts, onOpen, onDismiss }: { alerts: Alert[]; onOpen: (a: Alert) => void; onDismiss: (id: string) => void }) {
  if (!alerts.length) return null;
  return (
    <div className="alerts" role="status" aria-live="polite">
      {alerts.map((a) => (
        <div key={a.id} className="alert msgin" style={{ borderLeftColor: KIND_COLOR[a.kind] }}>
          <button type="button" className="alert-main" onClick={() => onOpen(a)}>
            <span className="tiny strong" style={{ color: KIND_COLOR[a.kind] }}>
              {KIND_WORD[a.kind]}
            </span>
            <span className="strong ellipsis">{a.title}</span>
            <span className="small dim alert-body">{a.body}</span>
          </button>
          <button type="button" className="close" aria-label="Dismiss" onClick={() => onDismiss(a.id)}>
            ×
          </button>
        </div>
      ))}
    </div>
  );
}
