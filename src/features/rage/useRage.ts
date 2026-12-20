import { useCallback, type RefObject } from "react";
import type { Feat } from "../achievements/achievements";
import type { FloorState } from "../projects/floor";
import type { Sound } from "../../shared/sound";
import type { Fx } from "./fx";
import { keyHeat, MAX_HEAT, VENT_AFTER_MS, VENT_TO } from "./heat";
import type { OrderScore } from "./orderScore";
import { LEVELS } from "./rage";
import { POINTS, STREAK_FROM } from "./score";
import type { Heat } from "./useHeat";
import type { RageFx } from "./useRageFx";
import type { Score } from "./useScore";
import type { Stage } from "./useStage";

const BOIL_COLOR = "#FF1F3D";
const BOIL_POPS_AT_MS = 400;
const BOIL_OVER_MS = 2600;
/** Angry keys this loud throw sparks. */
const SPARK_FROM_POINTS = 2;

/** The streak's shout grows with the multiplier. */
const streakShoutSize = (mult: number) => (mult >= 5 ? 92 : mult >= 3 ? 78 : 64);

type Deps = {
  floorRef: RefObject<FloorState>;
  heat: Heat;
  fx: RageFx;
  fxRef: RefObject<Fx | null>;
  stage: Stage;
  score: Score;
  feat: (e: Feat) => void;
  sfx: (sound: Sound) => void;
  showToast: (text: string) => void;
  reduced: boolean;
};

/** What the boss's anger does to the floor: the gauge filling, boiling over, sparks off the keys. */
export function useRage({ floorRef, heat, fx, fxRef, stage, score, feat, sfx, showToast, reduced }: Deps) {
  const { boilingRef, heatOf, setHeat, startBoil, endBoil, markTyped, keyPressed } = heat;
  const { flashOnce, quakeAll, quakeBox, shoutWord, joltBox } = fx;
  const { award, count } = score;
  const { box, rectOf, pointOf } = stage;

  const boil = useCallback(
    (projectId: string) => {
      if (!startBoil(projectId)) return;
      flashOnce();
      quakeAll();
      shoutWord("BOILING POINT", BOIL_COLOR);
      sfx("boil");
      const steamFrom = rectOf(box);
      if (steamFrom) fxRef.current?.steam(steamFrom);
      count("boils");
      feat({ type: "boil" });
      setTimeout(() => award([{ label: "Boiling point", points: POINTS.boil }]), BOIL_POPS_AT_MS);
      setTimeout(() => setHeat(projectId, VENT_TO), VENT_AFTER_MS);
      setTimeout(endBoil, BOIL_OVER_MS);
    },
    [award, box, count, endBoil, feat, flashOnce, fxRef, quakeAll, rectOf, setHeat, sfx, shoutWord, startBoil],
  );

  const addHeat = useCallback(
    (projectId: string, amount: number) => {
      markTyped();
      if (boilingRef.current) return;
      const next = Math.min(MAX_HEAT, heatOf(projectId) + amount);
      if (next >= MAX_HEAT) boil(projectId);
      else setHeat(projectId, next);
    },
    [boil, boilingRef, heatOf, markTyped, setHeat],
  );

  const onAngryKey = useCallback(
    (points: number, at: { x: number; y: number }) => {
      const id = floorRef.current.selectedId;
      if (!id) return;
      keyPressed(true, points);
      addHeat(id, keyHeat(points));
      if (reduced) return;
      joltBox();
      const spot = pointOf(at.x, at.y);
      if (points >= SPARK_FROM_POINTS && spot) fxRef.current?.sparks(spot.x, spot.y, points);
    },
    [addHeat, floorRef, fxRef, joltBox, keyPressed, pointOf, reduced],
  );

  const onTyped = useCallback(() => {
    markTyped();
    keyPressed(false);
  }, [keyPressed, markTyped]);

  /** An order went in: the box shakes at its level, the streak shouts, the bonuses pop, the gauge fills. */
  const orderLanded = useCallback(
    (projectId: string, scored: OrderScore, streakBefore: number) => {
      quakeBox(scored.level);
      if (scored.level < STREAK_FROM && streakBefore >= 2) showToast("Streak broken. That was way too polite.");
      if (scored.mult >= 2) shoutWord(`×${scored.mult} STREAK!`, LEVELS[scored.level].color, false, streakShoutSize(scored.mult));
      award(scored.bonuses, scored.mult, true);
      if (scored.heat >= MAX_HEAT) boil(projectId);
      else setHeat(projectId, scored.heat);
    },
    [award, boil, quakeBox, setHeat, shoutWord, showToast],
  );

  return { boil, addHeat, onAngryKey, onTyped, orderLanded };
}
