import { useCallback, useRef, useState, type RefObject } from "react";
import type { FloorState } from "../projects/floor";
import { coolAll } from "./coolAll";
import { RUSH_PER_KEY, rushNow } from "./fx";
import { MAX_HEAT } from "./heat";

/** Each project's rage gauge, the boiling point, and how hard the boss is typing. */
export function useHeat(floorRef: RefObject<FloorState>) {
  const [heats, setHeats] = useState<Record<string, number>>({});
  const heatRef = useRef<Record<string, number>>({});
  const [boiling, setBoiling] = useState(false);
  const boilingRef = useRef(false);
  const lastTyped = useRef(0);
  /** The last key press, and `rush`: how long the boss has been rage typing, 0 to 1. It builds
   *  with every angry key and drains once they stop, so the fire grows gradually. */
  const typing = useRef({ at: 0, angry: false, rush: 0 });

  const heatOf = useCallback((projectId: string | undefined) => (projectId === undefined ? 0 : heatRef.current[projectId] ?? 0), []);
  const selectedHeat = useCallback(() => heatOf(floorRef.current.selectedId), [floorRef, heatOf]);
  const setHeat = useCallback((projectId: string, value: number) => {
    heatRef.current = { ...heatRef.current, [projectId]: value };
    setHeats(heatRef.current);
  }, []);

  /** Starts a boil at the top of the gauge; false while one is already on. */
  const startBoil = useCallback(
    (projectId: string) => {
      if (boilingRef.current) return false;
      boilingRef.current = true;
      setBoiling(true);
      setHeat(projectId, MAX_HEAT);
      return true;
    },
    [setHeat],
  );
  const endBoil = useCallback(() => {
    boilingRef.current = false;
    setBoiling(false);
  }, []);

  const markTyped = useCallback(() => {
    lastTyped.current = Date.now();
  }, []);
  const keyPressed = useCallback((angry: boolean, points = 0) => {
    const at = Date.now();
    const rush = rushNow(typing.current, at);
    typing.current = { at, angry, rush: angry ? Math.min(1, rush + RUSH_PER_KEY * (1 + points)) : rush };
  }, []);
  const rush = useCallback(() => rushNow(typing.current, Date.now()), []);

  /** One tick of the clock; nothing cools while the gauge is boiling over. */
  const coolTick = useCallback(
    (now: number) => {
      if (boilingRef.current) return;
      const cooled = coolAll(heatRef.current, floorRef.current.selectedId, lastTyped.current, now);
      if (!cooled) return;
      heatRef.current = cooled;
      setHeats(cooled);
    },
    [floorRef],
  );

  return { heats, boiling, boilingRef, heatOf, selectedHeat, setHeat, startBoil, endBoil, markTyped, keyPressed, rush, coolTick };
}

export type Heat = ReturnType<typeof useHeat>;
