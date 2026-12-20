import { useEffect, useState } from "react";
import { matches } from "../../shared/keys";

/** Whether Caps Lock is on, read from every key anywhere in the window. */
export function useCapsLock() {
  const [caps, setCaps] = useState(false);
  useEffect(() => {
    const read = (e: KeyboardEvent) => setCaps(e.getModifierState("CapsLock"));
    window.addEventListener("keydown", read);
    window.addEventListener("keyup", read);
    return () => {
      window.removeEventListener("keydown", read);
      window.removeEventListener("keyup", read);
    };
  }, []);
  return [caps, setCaps] as const;
}

/** Runs `action` when `combo` is pressed anywhere; held-down repeats don't count. */
export function useShortcut(combo: string | undefined, action: () => void) {
  useEffect(() => {
    if (!combo) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || !matches(e, combo)) return;
      e.preventDefault();
      action();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [combo, action]);
}
