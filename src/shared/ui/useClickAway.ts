import { useEffect, useRef, type RefObject } from "react";
import { useLatest } from "../useLatest";

/** What counts as inside the popup: one element, or any element a test accepts. */
type Inside = RefObject<HTMLElement | null> | ((target: Element) => boolean);

const isInside = (inside: Inside, target: EventTarget | null) =>
  typeof inside === "function" ? target instanceof Element && inside(target) : target instanceof Node && !!inside.current?.contains(target);

/**
 * While `open`, a press anywhere outside `inside` calls `onAway`, the way a popup menu closes;
 * with `escape`, so does the Escape key.
 */
export function useClickAway(open: boolean, inside: Inside, onAway: () => void, { escape = false } = {}) {
  const latest = useLatest(onAway);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!isInside(inside, e.target)) latest.current();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") latest.current();
    };
    window.addEventListener("pointerdown", away);
    if (escape) window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("pointerdown", away);
      window.removeEventListener("keydown", key);
    };
  }, [open, inside, escape, latest]);
}

/** A ref for a popup that closes on a press outside it or on Escape. */
export function useDismiss<T extends HTMLElement>(open: boolean, close: () => void) {
  const ref = useRef<T>(null);
  useClickAway(open, ref, close, { escape: true });
  return ref;
}
