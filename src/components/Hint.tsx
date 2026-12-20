import type { ReactNode } from "react";
import { useHint, type HintId } from "../lib/hints";

/** A one-time hint beside the thing it's about; it shows once, and never covers the screen. */
export function Hint({ id, ready, place = "above", children }: { id: HintId; ready: boolean; place?: "above" | "below"; children: ReactNode }) {
  const { show, dismiss } = useHint(id, ready);
  if (!show) return null;
  return (
    <div className={`tip tip-${place}`} role="status">
      <p>{children}</p>
      <button type="button" className="tip-ok" onClick={dismiss}>
        Got it
      </button>
    </div>
  );
}
