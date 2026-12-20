import { useCallback, useRef, useState, type SetStateAction } from "react";

/**
 * State that shows for a while, then goes back to `off`. Showing it again restarts the clock, so a
 * new shout replaces the last one instead of being cut short by its timer.
 */
export function useBlip<T>(off: T) {
  const [value, setValue] = useState<T>(off);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const show = useCallback(
    (next: SetStateAction<T>, ms: number) => {
      setValue(next);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setValue(off), ms);
    },
    [off],
  );
  return [value, show] as const;
}

/** The next showing of an overlay: its count goes up, so the same words animate again. */
export const nextShowing = <T extends { n: number }>(prev: T | undefined, value: Omit<T, "n">): T => ({ ...value, n: (prev?.n ?? 0) + 1 }) as T;
