import type { Feat } from "../features/achievements/achievements";
import { withPreamble } from "../features/bots/bots";
import { ASK_RULES } from "../features/chat/ask";
import { modelLabel } from "../features/models/models";
import { newId, shiftCount } from "../features/projects/floor";
import type { OrderScore } from "../features/rage/orderScore";
import { withHandover, withRecap } from "../features/rage/rage";
import type { Foreman, Order, Project, Provider, Reply } from "../shared/types";

const TITLE_CHARS = 40;
/** An order asking for fewer helpers than this isn't a swarm. */
const SWARM_FROM = 2;

/** The foreman has a handover note or recap waiting for this order. */
export const handsOver = (f: Foreman) => Boolean(f.handoverPending && f.handover);

/**
 * What the agent gets: the order, after whatever the session still has to learn first. `preambles`
 * are who it's playing, for a new session, outermost last.
 */
export function composePrompt({ sent, foreman, preambles, skill, provider }: { sent: string; foreman: Foreman; preambles: readonly string[]; skill?: string; provider: Provider }): string {
  let prompt = sent;
  if (handsOver(foreman) && foreman.handover) prompt = foreman.recap ? withRecap(foreman.handover, sent) : withHandover(foreman.handover, sent);
  // Once per session, the agent learns how to ask a question the boss answers with a picker.
  if (!foreman.asks) prompt = withPreamble(ASK_RULES, prompt);
  for (const preamble of preambles) prompt = withPreamble(preamble, prompt);
  // The agent's own skill: its name leads the prompt for Claude Code, and travels beside it for
  // Codex; either way the words after the name are what the skill works on.
  if (skill && provider === "claude") prompt = prompt.trim() ? `/${skill}\n\n${prompt}` : `/${skill}`;
  return prompt;
}

export const newOrder = (words: string, sent: string, scored: OrderScore, p: Project, images: string[], checkpoint: string | undefined): Order => ({
  kind: "order",
  id: newId("o"),
  words,
  sent,
  added: scored.added,
  level: scored.level,
  points: scored.total,
  mult: scored.mult,
  mods: scored.mods,
  model: modelLabel(p),
  images,
  checkpoint,
});

export const newReply = (who: string, swarm: number, p: Project, words: string): Reply => ({
  kind: "reply",
  id: newId("r"),
  who,
  text: "",
  tools: [],
  crew: [],
  done: false,
  asked: swarm >= SWARM_FROM ? swarm : undefined,
  shift: shiftCount(p) + 1,
  title: words.slice(0, TITLE_CHARS),
  startedAt: Date.now(),
  provider: p.provider,
});

export const orderFeat = (scored: OrderScore, words: string, streakBefore: number, p: Project, voice: { shouted: boolean } | undefined): Feat => ({
  type: "order",
  level: scored.level,
  text: words,
  capsy: scored.reading.capsy,
  bangs: scored.reading.bangs,
  words: scored.reading.words,
  swarm: scored.mods.swarm,
  mega: scored.mods.mega,
  streak: scored.streak,
  streakBefore,
  bot: Boolean(p.bot),
  team: Boolean(p.team),
  remote: Boolean(p.machine),
  voice,
});
