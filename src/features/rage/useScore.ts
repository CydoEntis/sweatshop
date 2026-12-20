import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { loadStats, saveStats, type Stats } from "../../shared/storage";
import type { Fx } from "./fx";
import { levelForHeat } from "./heat";
import { pointsOf } from "./orderScore";
import { POP_STAGGER_MS, type Pops } from "./Overlays";
import { LEVELS } from "./rage";
import { STREAK_WINDOW_MS, type Bonus } from "./score";
import { nextShowing, useBlip } from "../../shared/useBlip";
import type { Heat } from "./useHeat";
import type { Stage } from "./useStage";

const POPS_MS = 2900;
const COUNT_UP_MS = 750;
/** The total takes off this long after the last bonus popped up. */
const FLY_AFTER_POPS_MS = 350;
/** Where the total takes off: in from the message box's top right corner. */
const FLY_FROM = { left: 90, up: 20 };

type Counted = "boils" | "slips" | "foremenFired";

const easeOutCubic = (k: number) => 1 - Math.pow(1 - k, 3);

/** The score and streak, saved as they change, and the bonuses that pop up and fly into it. */
export function useScore({ stage, heat, fxRef, reduced, showToast }: { stage: Stage; heat: Heat; fxRef: RefObject<Fx | null>; reduced: boolean; showToast: (text: string) => void }) {
  const [stats, setStats] = useState<Stats>(loadStats);
  const statsRef = useRef(stats);
  statsRef.current = stats;
  useEffect(() => saveStats(stats), [stats]);

  /** The score as the counter shows it, catching up with the real one. */
  const [shown, setShown] = useState(stats.score);
  const shownRef = useRef(shown);
  shownRef.current = shown;
  const [bump, setBump] = useState(0);
  const [pops, showPops] = useBlip<Pops | undefined>(undefined);
  const countRaf = useRef(0);
  const { box, score, rectOf } = stage;
  const { selectedHeat } = heat;

  const countTo = useCallback(
    (to: number) => {
      cancelAnimationFrame(countRaf.current);
      if (reduced) return setShown(to);
      const from = shownRef.current;
      const start = performance.now();
      const step = (t: number) => {
        const k = Math.min(1, (t - start) / COUNT_UP_MS);
        setShown(from + (to - from) * easeOutCubic(k));
        if (k < 1) countRaf.current = requestAnimationFrame(step);
      };
      countRaf.current = requestAnimationFrame(step);
    },
    [reduced],
  );

  const land = useCallback(() => {
    setBump((b) => b + 1);
    countTo(statsRef.current.score);
  }, [countTo]);

  /** Bonuses pop up one by one; then the total flies into the score and lands there. */
  const award = useCallback(
    (items: Bonus[], mult = 1, fly = false) => {
      if (!items.length) return;
      const total = pointsOf(items) * mult;
      showPops((p) => nextShowing(p, { items, mult, total }), POPS_MS);
      setStats((s) => ({ ...s, score: s.score + total }));
      const fx = fxRef.current;
      const from = rectOf(box);
      const to = rectOf(score);
      if (!fly || !fx?.running || !from || !to) {
        setTimeout(land, 0);
        return;
      }
      const color = LEVELS[levelForHeat(selectedHeat())].color;
      setTimeout(
        () =>
          fx.fly(
            `+${total.toLocaleString("en-US")}`,
            color,
            { x: from.x + from.w - FLY_FROM.left, y: from.y - FLY_FROM.up },
            { x: to.x + to.w / 2, y: to.y + to.h / 2 },
            land,
          ),
        items.length * POP_STAGGER_MS + FLY_AFTER_POPS_MS,
      );
    },
    [box, fxRef, land, rectOf, score, selectedHeat, showPops],
  );

  const count = useCallback((key: Counted, by = 1) => setStats((s) => ({ ...s, [key]: s[key] + by })), []);

  /** An order went in: the streak it leaves, whose window opens when the foreman replies. */
  const startStreak = useCallback((streak: number) => setStats((s) => ({ ...s, streak, bestStreak: Math.max(s.bestStreak, streak), lastReplyAt: 0 })), []);

  /** The foreman replied, or was shut up: a running streak's window starts now. */
  const replied = useCallback(() => {
    if (statsRef.current.streak > 0) setStats((s) => ({ ...s, lastReplyAt: Date.now() }));
  }, []);

  const expireStreak = useCallback(
    (now: number) => {
      const s = statsRef.current;
      if (s.streak <= 0 || !s.lastReplyAt || now - s.lastReplyAt <= STREAK_WINDOW_MS) return;
      if (s.streak >= 2) showToast("Streak lost. Rage faster next time.");
      setStats((x) => ({ ...x, streak: 0, lastReplyAt: 0 }));
    },
    [showToast],
  );

  return { stats, statsRef, shown, bump, pops, award, count, startStreak, replied, expireStreak };
}

export type Score = ReturnType<typeof useScore>;
