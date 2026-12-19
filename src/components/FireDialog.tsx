import type { Worker } from "../lib/types";
import { Dialog } from "./Dialog";

type Props = {
  worker?: Worker;
  onClose: () => void;
  onFire: (worker: Worker, replace: boolean) => void;
};

export function FireDialog({ worker, onClose, onFire }: Props) {
  const hasHistory = worker?.messages.some((m) => m.kind === "boss") ?? false;
  return (
    <Dialog open={worker !== undefined} title="Pink slip" onClose={onClose}>
      {worker && (
        <>
          <p>
            Fire <strong>Worker #{worker.badge}</strong>?
          </p>
          <p className="muted small">
            {hasHistory
              ? "Fire and replace: they write a handover note first, and a new hire picks up where they left off."
              : "They haven't done anything yet, so there's nothing to hand over."}
          </p>
          <div className="dialog-actions">
            <button type="button" className="btn ghost" onClick={onClose}>
              Keep them
            </button>
            <button type="button" className="btn" onClick={() => onFire(worker, false)}>
              Just fire
            </button>
            <button type="button" className="btn danger" onClick={() => onFire(worker, true)}>
              Fire &amp; replace
            </button>
          </div>
        </>
      )}
    </Dialog>
  );
}
