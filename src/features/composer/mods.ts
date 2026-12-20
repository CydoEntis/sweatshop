import { MAX_SWARM, MIN_SWARM } from "../rage/rage";
import type { Mods } from "../../shared/types";
import type { SkillId } from "./skills";

export const DEFAULT_SWARM = 8;

/** The skills that stick to the next order instead of happening straight away. */
export type ModId = Extract<SkillId, "swarm" | "maxswarm" | "megacook" | "cook" | "overtime">;

/** A mod switched on for the next order, as its chip under the box reads. */
export type ModToken = { id: ModId; text: string };

const clampSwarm = (count: number) => Math.max(MIN_SWARM, Math.min(MAX_SWARM, count));

type Flag = "mega" | "cook" | "overtime";
const FLAG_OF: Partial<Record<ModId, Flag>> = { megacook: "mega", cook: "cook", overtime: "overtime" };

function flip(mods: Mods, flag: Flag) {
  return { mods: { ...mods, [flag]: !mods[flag] }, on: !mods[flag] };
}

/** The mods after a mod skill is used from the menu, and whether that mod ended up on. */
export function toggleMod(mods: Mods, id: SkillId, count?: number): { mods: Mods; on: boolean } | undefined {
  if (id === "swarm") {
    const swarm = count ? clampSwarm(count) : mods.swarm && !mods.max ? 0 : DEFAULT_SWARM;
    return { mods: { ...mods, swarm, max: false }, on: swarm > 0 };
  }
  if (id === "maxswarm") {
    const max = !mods.max;
    return { mods: { ...mods, max, swarm: max ? MAX_SWARM : 0 }, on: max };
  }
  const flag = FLAG_OF[id as ModId];
  return flag && flip(mods, flag);
}

/** The mods an order typed after a mod skill goes with: `/swarm 6 add caching` sends with a swarm of 6. */
export function withModOn(mods: Mods, id: SkillId, count?: number): Mods {
  const swarm = id === "swarm" ? clampSwarm(count ?? DEFAULT_SWARM) : mods.swarm;
  return {
    ...mods,
    swarm: id === "maxswarm" ? MAX_SWARM : swarm,
    max: id === "maxswarm" || (id !== "swarm" && mods.max),
    mega: mods.mega || id === "megacook",
    cook: mods.cook || id === "cook",
    overtime: mods.overtime || id === "overtime",
  };
}

export function modTokens(mods: Mods): ModToken[] {
  const tokens: ModToken[] = [];
  if (mods.max) tokens.push({ id: "maxswarm", text: `/maxswarm ×${MAX_SWARM}` });
  else if (mods.swarm) tokens.push({ id: "swarm", text: `/swarm ×${mods.swarm}` });
  if (mods.mega) tokens.push({ id: "megacook", text: "/megacook" });
  if (mods.cook) tokens.push({ id: "cook", text: "/cook" });
  if (mods.overtime) tokens.push({ id: "overtime", text: "/overtime" });
  return tokens;
}

/** The change that takes one mod's chip off. */
export function modOff(id: ModId): Partial<Mods> {
  const flag = FLAG_OF[id];
  return flag ? { [flag]: false } : { swarm: 0, max: false };
}
