import { useEffect, useState } from "react";
import { burnRate, currentShift } from "../features/crew/crew";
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
      setNow(t);
      coolTick(t);
      expireStreak(t);
      setBurnHistory((b) => [...b.slice(-(BURN_SAMPLES - 1)), crewBurn(selectedNow(), t)]);
    }, TICK_MS);
    return () => clearInterval(timer);
  }, [coolTick, expireStreak, selectedNow]);

  return { now, burnHistory };
}
