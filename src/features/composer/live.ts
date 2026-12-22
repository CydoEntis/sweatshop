import type { Project, Reply } from "../../shared/types";

/** Whether what the boss types while the foreman works can reach it at once, and if not, why it waits. */
export type Live = { live: true } | { live: false; why: string };

export const LIVE_PLACEHOLDER = "Message the foreman, it hears you while the employees work";

/**
 * Claude Code takes another message on the input it keeps open for the foreman. Codex, a team's
 * bots and another computer's foreman have no such input, so what is said to them waits its turn.
 */
export function liveStatus(p: Pick<Project, "provider" | "team" | "machine">, running: Pick<Reply, "handover" | "compact"> | undefined): Live {
  if (!running) return { live: false, why: "The foreman is free: this goes in as an order." };
  if (p.provider !== "claude") return { live: false, why: "Codex takes a message only between orders, so it waits in the queue." };
  if (p.team) return { live: false, why: "A team's PM takes one order at a time, so this waits in the queue." };
  if (p.machine) return { live: false, why: "Over ssh the foreman can't be reached mid-order, so this waits in the queue." };
  if (running.handover || running.compact) return { live: false, why: "This is a housekeeping order with no one to talk to, so this waits in the queue." };
  return { live: true };
}

export type BusySend = "live" | "queue";

/** A message to a busy foreman goes straight in when it can, but a skill's call is an order and waits. */
export const planBusySend = (out: { skill?: unknown }, live: Live): BusySend => (live.live && !out.skill ? "live" : "queue");

export const BUSY_PLACEHOLDER = "Type the next order, it goes in when the foreman is done";
