/**
 * A bot's strength is how it works, not just a label: each one sets the bot's model and reasoning
 * from the agent's own list, and adds one working-style line to its preamble. Chaotic rolls a new
 * model and reasoning for each new session. Pure; no I/O.
 */

import { CLAUDE_MODELS, EFFORTS, type ModelChoice } from "../models/models";
import type { Effort, Provider } from "../../shared/types";
import type { Bot, BotTag } from "./bots";

/** The model and reasoning a bot runs on. An empty model is the agent's own default. */
export type ModelPick = { model: string; effort?: Effort };

/** What a strength asks for. `family` is part of a model id; with none, the agent's default model. */
type Want = { family?: string; effort: Effort | "lowest" };

/**
 * Claude Code's current models go by family aliases ("sonnet"), which always mean the newest of
 * that family. Codex lists its models at run time, so only Cheap looks for a smaller one by name
 * and the rest use whatever Codex runs by default.
 */
const WANTS: Record<Provider, Record<Exclude<BotTag, "Chaotic">, Want>> = {
  claude: {
    Fast: { family: "sonnet", effort: "low" },
    Careful: { family: "opus", effort: "high" },
    Cheap: { family: "haiku", effort: "lowest" },
  },
  codex: {
    Fast: { effort: "low" },
    Careful: { effort: "high" },
    Cheap: { family: "mini", effort: "lowest" },
  },
};

/** The one line each strength adds to what the bot is told: how it goes about the work. */
export const STRENGTH_RULE: Record<BotTag, string> = {
  Fast: "Work fast: do the simplest thing that works, and say what you skipped.",
  Careful: "Work carefully: run the relevant tests and checks before you say it's done, and say what you ran.",
  Cheap: "Work cheap: keep replies and diffs short, and read only the files you need.",
  Chaotic: "Work unpredictably: try the unusual approach when it might work better, and say why you picked it. Never gamble with the boss's files, data or git history.",
};

const current = (choices: readonly ModelChoice[], provider: Provider) => choices.filter((m) => m.provider === provider && m.tag !== "Older");

/** A family's model: the alias itself if listed, else the first current id that has it in. */
function findFamily(list: readonly ModelChoice[], family: string): ModelChoice | undefined {
  return list.find((m) => m.id === family) ?? list.find((m) => m.id && m.id.toLowerCase().includes(family));
}

/** The level asked for if the model takes it, else the nearest it does (the lower one on a tie). */
export function fitEffort(effort: Effort, takes: readonly Effort[] | undefined): Effort | undefined {
  if (!takes) return effort;
  if (!takes.length) return undefined;
  const ids = EFFORTS.map((e) => e.id);
  const at = ids.indexOf(effort);
  return [...takes].sort((a, b) => Math.abs(ids.indexOf(a) - at) - Math.abs(ids.indexOf(b) - at) || ids.indexOf(a) - ids.indexOf(b))[0];
}

/**
 * What a strength sets, from the models this agent lists. Chaotic has no fixed pick: it rolls one
 * per session (`rollPick`).
 */
export function strengthPick(tag: BotTag, provider: Provider, choices: readonly ModelChoice[]): ModelPick | undefined {
  if (tag === "Chaotic") return undefined;
  const want = WANTS[provider][tag];
  const list = current(choices, provider);
  const model = (want.family && findFamily(list, want.family)) || list.find((m) => m.id === "");
  const takes = model?.efforts;
  const effort = want.effort === "lowest" ? (takes?.[0] ?? "low") : fitEffort(want.effort, takes);
  return { model: model?.id ?? "", effort };
}

/** A random current model of this agent (its default only when it lists nothing else) and a level it takes. */
export function rollPick(provider: Provider, choices: readonly ModelChoice[], random: () => number = Math.random): ModelPick {
  const list = current(choices, provider);
  const named = list.filter((m) => m.id);
  const pool = named.length ? named : list;
  const model = pool[Math.floor(random() * pool.length) % Math.max(1, pool.length)];
  const levels = model?.efforts ?? EFFORTS.map((e) => e.id);
  const effort = levels[Math.floor(random() * levels.length) % Math.max(1, levels.length)];
  return { model: model?.id ?? "", effort };
}

/** A bot with a strength: its tag, and the model and reasoning that strength runs on. */
export function withStrength(bot: Bot, tag: BotTag, choices: readonly ModelChoice[]): Bot {
  const pick = strengthPick(tag, bot.provider, choices);
  // A Chaotic bot's own model only shows until its first session rolls one.
  return pick ? { ...bot, tag, model: pick.model, effort: pick.effort, random: undefined } : { ...bot, tag, model: "", effort: undefined, random: true };
}

/** The bot's model and reasoning differ from what its strength sets: the boss picked them by hand, or it was built before strengths did anything. */
export function customised(bot: Bot, choices: readonly ModelChoice[]): boolean {
  const pick = strengthPick(bot.tag, bot.provider, choices);
  if (!pick) return !bot.random;
  return Boolean(bot.random) || bot.model !== pick.model || bot.effort !== pick.effort;
}

/** The model a pick runs on, by the name the agent gives it. */
export function pickName(pick: ModelPick, provider: Provider, choices: readonly ModelChoice[]): string {
  const listed = choices.find((m) => m.provider === provider && m.id === pick.model);
  return listed?.name ?? (pick.model || "Default");
}

const effortWord = (effort: Effort | undefined) => (EFFORTS.find((e) => e.id === effort)?.name.toLowerCase() ?? "default") + " reasoning";

/** What a strength sets, in a few words: "Haiku · low reasoning". */
export function strengthLabel(tag: BotTag, provider: Provider, choices: readonly ModelChoice[]): string {
  const pick = strengthPick(tag, provider, choices);
  if (!pick) return "Random model · random reasoning";
  return `${pickName(pick, provider, choices)} · ${effortWord(pick.effort)}`;
}

/** The model and reasoning a bot starts a session on: its own, or for a Chaotic bot a fresh roll. */
export function sessionPick(bot: Bot, choices: readonly ModelChoice[], random: () => number = Math.random): ModelPick {
  return bot.random ? rollPick(bot.provider, choices, random) : { model: bot.model, effort: bot.effort };
}

/** Claude's aliases always work, so a strength can be set before Claude Code lists its models. */
export const FALLBACK_CHOICES: readonly ModelChoice[] = CLAUDE_MODELS;
