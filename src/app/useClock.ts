import { useEffect, useState } from "react";
import { burnRate, currentShift } from "../features/crew/crew";
import { isBusy } from "../features/projects/floor";
import { TICK_MS } from "../features/rage/heat";
import type { Project } from "../shared/types";

/** Burn-rate samples kept for the crew's sparkline. */
const BURN_SAMPLES = 40;

/** Tokens a second the open project's crew is burning right now. */
function crewBurn(p: Project | undefined, now: number): number {
  const shift = p && currentShift(p);
  return shift ? shift.crew.reduce((sum, h) => sum + burnRate(h, now), 0) : 0;
}

type Deps = {
  coolTick: (now: number) => void;
  expireStreak: (now: number) => void;
  selectedNow: () => Project | undefined;
};

/** The clock: heat cools, streaks run out, the crew's burn is sampled. */
export function useClock({ coolTick, expireStreak, selectedNow }: Deps) {
  const [now, setNow] = useState(Date.now);
  const [burnHistory, setBurnHistory] = useState<number[]>([]);

  useEffect(() => {
    const timer = setInterval(() => {
      const t = Date.now();
      const p = selectedNow();
      // Every render of the window starts here, so with nothing running it moves once a second:
      // enough for countdowns and ages. An unchanged value renders nothing.
      const working = Boolean(p && isBusy(p));
      setNow((was) => (working || Math.floor(t / 1000) !== Math.floor(was / 1000) ? t : was));
      coolTick(t);
      expireStreak(t);
      const burn = crewBurn(p, t);
      // A flat line stays the same line.
      setBurnHistory((b) => (burn === 0 && b.length === BURN_SAMPLES && b.every((v) => v === 0) ? b : [...b.slice(-(BURN_SAMPLES - 1)), burn]));
    }, TICK_MS);
    return () => clearInterval(timer);
  }, [coolTick, expireStreak, selectedNow]);

  return { now, burnHistory };
}
