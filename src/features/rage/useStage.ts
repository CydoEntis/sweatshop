import { useCallback, useRef, type RefObject } from "react";
import type { Rect } from "./fx";

/** The app window and the parts of it the fire draws around, in the fire canvas's coordinates. */
export function useStage() {
  const root = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const score = useRef<HTMLSpanElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  /** Where an element sits in the window, or nothing while it or the window isn't on screen. */
  const rectOf = useCallback((el: RefObject<Element | null>): Rect | undefined => {
    const r = el.current?.getBoundingClientRect();
    const o = root.current?.getBoundingClientRect();
    return r && o ? { x: r.left - o.left, y: r.top - o.top, w: r.width, h: r.height } : undefined;
  }, []);

  /** A point on the screen, in the window's coordinates. */
  const pointOf = useCallback((x: number, y: number) => {
    const o = root.current?.getBoundingClientRect();
    return o && { x: x - o.left, y: y - o.top };
  }, []);

  return { root, box, score, canvas, rectOf, pointOf };
}

export type Stage = ReturnType<typeof useStage>;
