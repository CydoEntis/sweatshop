import { useEffect, useState } from "react";
import { burnRate, currentShift } from "../features/crew/crew";
import { TICK_MS } from "../features/rage/heat";
import type { Project } from "../shared/types";

/** Burn-rate samples kept for the crew's sparkline. */
const BURN_SAMPLES = 40;

/** The sparkline's samples with the newest added; a flat line stays the same array. */
export function pushBurn(history: number[], burn: number): number[] {
  if (burn === 0 && history.length === BURN_SAMPLES && history.every((v) => v === 0)) return history;
  return [...history.slice(-(BURN_SAMPLES - 1)), burn];
}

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
    // Heat and streaks are looked at every tick, but nothing on screen is finer than a second, and
    // every state change here redraws the whole window. So the window hears from the clock once a
    // second; the burn samples keep their own pace in between and arrive together.
    let samples: number[] = [];
    let second = Math.floor(Date.now() / 1000);
    const timer = setInterval(() => {
      const t = Date.now();
      coolTick(t);
      expireStreak(t);
      samples = pushBurn(samples, crewBurn(selectedNow(), t));
      if (Math.floor(t / 1000) === second) return;
      second = Math.floor(t / 1000);
      setNow(t);
      setBurnHistory(samples);
    }, TICK_MS);
    return () => clearInterval(timer);
  }, [coolTick, expireStreak, selectedNow]);

  return { now, burnHistory };
}
