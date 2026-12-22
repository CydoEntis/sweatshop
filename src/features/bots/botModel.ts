/** A bot's agent, model and reasoning as the property pills list and name them. Pure; no I/O. */

import { EFFORTS, modelName, type ModelChoice } from "../models/models";
import type { Effort, Provider } from "../../shared/types";

/** Levels offered for a model that doesn't list its own. */
export const COMMON_EFFORTS: readonly Effort[] = ["low", "medium", "high"];

/** The level asked for if the model takes it, else the nearest it does (the lower one on a tie). */
export function fitEffort(effort: Effort | undefined, takes: readonly Effort[] | undefined): Effort | undefined {
  if (!takes || !effort) return effort;
  const ids = EFFORTS.map((e) => e.id);
  const at = ids.indexOf(effort);
  return [...takes].sort((a, b) => Math.abs(ids.indexOf(a) - at) - Math.abs(ids.indexOf(b) - at) || ids.indexOf(a) - ids.indexOf(b))[0];
}

/** The model a bot runs on, by the name its agent gives it: "Sonnet", or "Default". */
export function botModelName(bot: { provider: Provider; model: string }, choices: readonly ModelChoice[] = []): string {
  return choices.find((m) => m.provider === bot.provider && m.id === bot.model)?.name ?? modelName(bot);
}

export const effortName = (effort: Effort | undefined) => EFFORTS.find((e) => e.id === effort)?.name ?? "Default";
