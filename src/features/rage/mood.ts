import { bossName } from "../projects/floor";
import type { Project, RageLevel } from "../../shared/types";
import { LEVELS } from "./rage";

/** Past this on the gauge the foreman has stopped coping altogether. */
const LEFT_BODY_HEAT = 95;

export type Mood = {
  mood: string;
  moodShort: string;
  /** Calm and unwarned: shown cold, in ice blue. */ chill: boolean;
};

/** How the open project's foreman is taking it: a few words, and the line with their name. */
export function moodOf(
  p: Project | undefined,
  level: RageLevel,
  heat: number,
  boiling: boolean,
): Mood {
  if (!p?.foreman)
    return { mood: "", moodShort: "foreman on the way", chill: false };
  const gone = boiling || heat >= LEFT_BODY_HEAT;
  const moodShort = gone
    ? "has left their body"
    : p.warned
      ? "updating their resume"
      : LEVELS[level].mood.replace(/^is /, "");
  return {
    mood: `${bossName(p, true)} ${moodShort.startsWith("has") ? moodShort : `is ${moodShort}`}`,
    moodShort,
    chill: !gone && !p.warned && level === 0,
  };
}
