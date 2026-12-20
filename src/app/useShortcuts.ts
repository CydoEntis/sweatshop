import { useEffect, useRef, type RefObject } from "react";
import { isBusy } from "../features/projects/floor";
import { matches } from "../shared/keys";
import type { Project, Settings } from "../shared/types";

type Deps = {
  settingsRef: RefObject<Settings>;
  selectedNow: () => Project | undefined;
  togglePalette: () => void;
  newProject: () => void;
  toggleFloor: () => void;
  shutUp: (projectId: string) => Promise<void>;
};

/** The boss's shortcuts (Settings → Shortcuts), from anywhere. Esc is the app's own, since it closes things first. */
export function useShortcuts({ settingsRef, selectedNow, togglePalette, newProject, toggleFloor, shutUp }: Deps) {
  // Shut up changes while the foreman stops; the listener stays put and calls the latest one.
  const shutUpRef = useRef(shutUp);
  shutUpRef.current = shutUp;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.key === "Escape") return;
      const keys = settingsRef.current.keys;
      const p = selectedNow();
      const take = (action: () => void) => {
        e.preventDefault();
        action();
      };
      if (matches(e, keys.palette)) take(togglePalette);
      else if (matches(e, keys.newProject)) take(newProject);
      else if (matches(e, keys.floor) && p && !p.fresh) take(toggleFloor);
      else if (matches(e, keys.shutUp) && p && isBusy(p)) take(() => void shutUpRef.current(p.id));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [newProject, selectedNow, settingsRef, toggleFloor, togglePalette]);
}
