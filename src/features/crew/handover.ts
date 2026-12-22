import type { Foreman } from "../../shared/types";

/**
 * The foreman starting a new session that gets Sweatshop's recap of the chat with the next
 * order, since the new session can't see the old one's memory.
 */
export const restartWithRecap = (foreman: Foreman, recap: string): Foreman => ({
  ...foreman,
  sessionId: undefined,
  handover: recap || undefined,
  handoverPending: Boolean(recap),
  recap: true,
  asks: false,
});

/** Tells the boss the recap is coming, when there is one. */
export const recapNote = (recap: string) => (recap ? " They get a recap of this chat with your next order." : "");

/** The foreman's session ended with nothing carried over, like Claude Code's /clear. */
export const startOver = (foreman: Foreman): Foreman => restartWithRecap(foreman, "");
