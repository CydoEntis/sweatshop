import { compactNumber } from "../../shared/format";
import type { Project, Provider } from "../../shared/types";

/** How full a chat's context is: what the last request carried, and the model's window once the agent has said. */
export type Context = { tokens: number; window?: number };

const CLAUDE_WINDOW = 200_000;
const CLAUDE_LONG_WINDOW = 1_000_000;
const CODEX_WINDOW = 272_000;
const WARM_FROM = 70;
const HOT_FROM = 90;
export const DEFAULT_REMIND = 85;

/** The window to measure against: the agent's own figure when it gave one, else a safe guess for the model. */
export function windowFor(provider: Provider, model: string, reported?: number): number {
  if (reported && reported > 0) return reported;
  if (provider === "codex") return CODEX_WINDOW;
  return /\[1m\]|-1m\b/i.test(model) ? CLAUDE_LONG_WINDOW : CLAUDE_WINDOW;
}

/** Whole percent full, never past 100. */
export const contextPercent = (tokens: number, window: number) => (window > 0 ? Math.min(100, Math.round((tokens / window) * 100)) : 0);

export type Heat = "calm" | "warm" | "hot";

export const contextHeat = (percent: number): Heat => (percent > HOT_FROM ? "hot" : percent > WARM_FROM ? "warm" : "calm");

export type Meter = { percent: number; heat: Heat; used: number; window: number };

/** The chat's meter, or nothing before the agent has reported any context. */
export function meterFor(p: Pick<Project, "provider" | "model" | "context">): Meter | undefined {
  if (!p.context?.tokens) return undefined;
  const window = windowFor(p.provider, p.model, p.context.window);
  const percent = contextPercent(p.context.tokens, window);
  return { percent, heat: contextHeat(percent), used: p.context.tokens, window };
}

export const meterTip = (m: Meter) => `This chat uses ${compactNumber(m.used)} of ${compactNumber(m.window)} tokens (${m.percent}% full). Click to compact it.`;

/** A reminder is due when the setting is on and the chat is at or past it. */
export const shouldRemind = (percent: number, remindAt: number) => remindAt > 0 && percent >= remindAt;

/** The line under a compacted chat. */
export function compactNote(before?: number | null, after?: number | null): string {
  if (before == null) return "Compacted: the chat is shorter now.";
  if (after == null) return `Compacted: ${compactNumber(before)} tokens, now a short summary.`;
  return `Compacted: ${compactNumber(before)} tokens → ${compactNumber(after)} tokens`;
}

/** `/compact keep the API decisions` is the command and its focus; any other `/word` is not it. */
export function parseCompact(draft: string): { focus: string } | undefined {
  const m = /^\/compact(?:\s+([\s\S]*))?$/i.exec(draft.trim());
  return m ? { focus: (m[1] ?? "").trim() } : undefined;
}

/** What Claude Code is sent to compact the session. */
export const compactPrompt = (focus: string) => (focus ? `/compact ${focus}` : "/compact");

/** The divider a clear leaves in the chat; everything above it stays visible. */
export const CLEARED_NOTE = "Context cleared · the next order starts a fresh session";

/** Why a chat can't be cleared right now, as the toast says it; undefined when it can. */
export function clearRefusal(chat: { fresh: boolean; busy: boolean; hasSession: boolean }): string | undefined {
  if (chat.fresh) return "Nothing to clear yet.";
  if (chat.busy) return "Wait for this order to finish, or press Stop first";
  if (!chat.hasSession) return "This chat already starts a fresh session.";
  return undefined;
}
