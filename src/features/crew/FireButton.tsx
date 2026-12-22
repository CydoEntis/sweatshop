import type { Helper } from "../../shared/types";
import { ICON, Stroke } from "../../shared/ui/Icons";
import { canStopHelper } from "./crew";

/** Fires one working helper, which stops it right now. Nothing shows for a helper that can't be fired. */
export function FireButton({ h, onFire, text }: { h: Helper; onFire?: (id: string) => void; text?: boolean }) {
  if (!onFire || !canStopHelper(h)) return null;
  return (
    <button type="button" className={`fire-btn${text ? " with-text" : ""}`} aria-label="Fire this employee" title="Fire this employee: stops it right now" onClick={() => onFire(h.id)}>
      <Stroke d={ICON.close} size={13} width={2.6} />
      {text && "Fire"}
    </button>
  );
}
