import { useCallback, useEffect, useRef, useState } from "react";
import { loadProgress, saveProgress } from "../../shared/storage";
import type { Sound } from "../../shared/sound";
import type { Bonus } from "../rage/score";
import { ACHIEVEMENTS, record, TIER_POINTS, type Achievement, type Feat } from "./achievements";

/** How long an "achievement unlocked" card stays up. */
const UNLOCK_MS = 4_500;

/**
 * What the boss has earned, saved as it changes, and the cards for the ones just earned.
 * `score` and `tokens` are the totals; whatever changed them counts.
 */
export function useAchievements({ sfx, award, score, tokens }: { sfx: (sound: Sound) => void; award: (items: Bonus[]) => void; score: number; tokens: number }) {
  const [progress, setProgress] = useState(loadProgress);
  const progressRef = useRef(progress);
  /** Earned achievements waiting for their card, oldest first. */
  const [unlocks, setUnlocks] = useState<Achievement[]>([]);
  const awardRef = useRef(award);
  awardRef.current = award;

  useEffect(() => saveProgress(progress), [progress]);
  // One card at a time; the next drops in when this one goes.
  useEffect(() => {
    if (!unlocks.length) return;
    const t = window.setTimeout(() => setUnlocks((q) => q.slice(1)), UNLOCK_MS);
    return () => window.clearTimeout(t);
  }, [unlocks]);

  /** Counts something the boss did toward achievements, and celebrates any just earned. */
  const feat = useCallback(
    (e: Feat) => {
      const r = record(progressRef.current, e);
      progressRef.current = r.progress;
      setProgress(r.progress);
      if (!r.earned.length) return;
      setUnlocks((q) => [...q, ...r.earned]);
      sfx("trophy");
      awardRef.current(r.earned.map((a) => ({ label: a.name, points: TIER_POINTS[a.tier] })));
    },
    // Stable, so the many callbacks that count things don't need it in their dependencies.
    [sfx],
  );

  useEffect(() => feat({ type: "score", score }), [feat, score]);
  useEffect(() => feat({ type: "tokens", total: tokens }), [feat, tokens]);

  /** The list shows what was earned, so no card drops in over it. */
  const clearUnlocks = useCallback(() => setUnlocks([]), []);
  const previewUnlock = useCallback(() => setUnlocks((q) => [...q, ACHIEVEMENTS[0]!]), []);

  return {
    progress,
    unlocks,
    trophies: { got: Object.keys(progress.unlocked).length, total: ACHIEVEMENTS.length },
    feat,
    clearUnlocks,
    previewUnlock,
  };
}
