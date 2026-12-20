import { bossName } from "../projects/floor";
import type { Project, RageLevel } from "../../shared/types";
import { LEVELS } from "./rage";

/** Past this on the gauge the foreman has stopped coping altogether. */
const LEFT_BODY_HEAT = 95;

/** How the open project's foreman is taking it: a few words, and the line with their name. */
export function moodOf(p: Project | undefined, level: RageLevel, heat: number, boiling: boolean): { mood: string; moodShort: string } {
  if (!p?.foreman) return { mood: "", moodShort: "foreman on the way" };
  const moodShort = boiling || heat >= LEFT_BODY_HEAT ? "has left their body" : p.warned ? "updating their resume" : LEVELS[level].mood.replace(/^is /, "");
  return { mood: `${bossName(p, true)} ${moodShort.startsWith("has") ? moodShort : `is ${moodShort}`}`, moodShort };
}
