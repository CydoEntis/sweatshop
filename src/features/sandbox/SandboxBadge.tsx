import { ICON, Stroke } from "../../shared/ui/Icons";
import type { Guarded } from "./sandbox";

/** A shield, lit when commands run fenced in; the words say which fence, or why there's none. */
export function SandboxBadge({ guard, onClick }: { guard: Guarded; onClick?: () => void }) {
  const label = guard.text;
  const body = <Stroke d={ICON.shield} size={14} width={2.2} />;
  return onClick ? (
    <button type="button" className={`sandbox-badge${guard.on ? " on" : ""}`} title={label} aria-label={label} onClick={onClick}>
      {body}
    </button>
  ) : (
    <span className={`sandbox-badge${guard.on ? " on" : ""}`} title={label} role="img" aria-label={label}>
      {body}
    </span>
  );
}
