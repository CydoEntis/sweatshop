import type { Project } from "../lib/types";
import { Dialog } from "./Dialog";

type Props = {
  project?: Project;
  onClose: () => void;
  onFire: (project: Project, replace: boolean) => void;
};

export function FireDialog({ project, onClose, onFire }: Props) {
  const foreman = project?.foreman;
  const hasHistory = project?.messages.some((m) => m.kind === "foreman" && m.foremanBadge === foreman?.badge) ?? false;
  return (
    <Dialog open={project !== undefined} title="Pink slip" onClose={onClose}>
      {project && foreman && (
        <>
          <p>
            Fire <strong>Foreman {foreman.badge}</strong>?
          </p>
          <p className="muted small">
            {hasHistory
              ? "Fire and replace: they write a handover note first, and the new foreman reads it before your next order. Their crew goes with them."
              : "They haven't done anything yet, so there's nothing to hand over."}
          </p>
          <div className="dialog-actions">
            <button type="button" className="btn ghost" onClick={onClose}>
              Keep them
            </button>
            <button type="button" className="btn" onClick={() => onFire(project, false)}>
              Just fire
            </button>
            <button type="button" className="btn danger" onClick={() => onFire(project, true)}>
              Fire &amp; replace
            </button>
          </div>
        </>
      )}
    </Dialog>
  );
}
