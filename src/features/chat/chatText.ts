/** The words the chat shows around orders and replies. Pure: messages in, text out. */

import { swarmSize } from "../rage/rage";
import { plural } from "../../shared/format";
import type { Helper, Order } from "../../shared/types";

/** Turns text into a Markdown quote, each line marked, for the message box. */
export const quoteOf = (text: string) =>
  text
    .trim()
    .split("\n")
    .map((line) => (line.trim() ? `> ${line}` : ">"))
    .join("\n");

/** The full story of an order, a hover away: model, streak and the mods it was sent with. */
export function orderDetail(m: Order): string {
  const swarm = swarmSize(m.mods);
  return [m.model, m.mult > 1 && `×${m.mult} streak`, m.mods.mega && "mega cook", swarm >= 2 && `asked for ${swarm} employees`, m.mods.cook && "unsupervised", m.mods.overtime && "overtime"]
    .filter(Boolean)
    .join(" · ");
}

/** "3 helpers · 1 working", or bots for a team's crew. */
export function crewWord(crew: readonly Helper[]): string {
  const working = crew.filter((h) => h.status === "working").length;
  const failed = crew.filter((h) => h.status === "failed").length;
  const stopped = crew.filter((h) => h.status === "stopped").length;
  const word = plural(crew.length, crew.some((h) => h.look) ? "bot" : "employee");
  return `${word}${working ? ` · ${working} working` : failed ? ` · ${failed} failed` : ""}${stopped ? ` · ${stopped} stopped` : ""}`;
}

export type Section = "notes" | "tools" | "crew" | "files";

/**
 * The reply section that's open. Until the boss picks one (undefined) the changed files show,
 * since they're the shift's real output; null is the boss closing them all.
 */
export const openSection = (picked: Section | null | undefined, files: number): Section | undefined =>
  picked === undefined ? (files > 0 ? "files" : undefined) : (picked ?? undefined);
