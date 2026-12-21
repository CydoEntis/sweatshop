import { useEffect, useRef, useState } from "react";

const COUNT_UP_MS = 750;

const easeOutCubic = (k: number) => 1 - Math.pow(1 - k, 3);

/**
 * A number catching up with `target` over a few frames. Call it in the component that draws the
 * number: every frame renders that component again, and only that one.
 */
export function useCountUp(target: number, still: boolean): number {
  const [shown, setShown] = useState(target);
  const now = useRef(shown);
  now.current = shown;
  useEffect(() => {
    if (still) return setShown(target);
    const from = now.current;
    if (from === target) return;
    const start = performance.now();
    let frame = requestAnimationFrame(function step(t) {
      const k = Math.min(1, Math.max(0, (t - start) / COUNT_UP_MS));
      setShown(from + (target - from) * easeOutCubic(k));
      if (k < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [target, still]);
  return still ? target : shown;
}
