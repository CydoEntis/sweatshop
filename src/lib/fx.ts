/** One-off effects the furnace draws: sparks from a slammed key, steam when the gauge vents. */
export type Burst = { kind: "sparks" | "steam"; amount: number };

type Listener = (burst: Burst) => void;
const listeners = new Set<Listener>();

export function onBurst(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function burst(kind: Burst["kind"], amount: number) {
  for (const listener of listeners) listener({ kind, amount });
}

export const prefersReducedMotion = () =>
  typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
