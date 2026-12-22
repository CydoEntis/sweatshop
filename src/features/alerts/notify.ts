/**
 * What to tell the boss when an order ends somewhere they aren't looking. Pure: the app decides
 * where it shows (a card in the window, the system's notifications, a flashing taskbar icon).
 */

import { splitAsk } from "../chat/ask";
import { projectLabel } from "../projects/floor";
import type { BotLook } from "../bots/bots";
import type { Project, Reply, ToastKind } from "../../shared/types";

export type AlertKind = "done" | "needs" | "question" | "bot";
export type Alert = { id: string; projectId: string; kind: AlertKind; title: string; body: string; look?: BotLook };

/** The notification switch each alert answers to: a question needs you, like a failure. */
export const toastKind = (kind: AlertKind): ToastKind => (kind === "question" ? "needs" : kind);

const BODY_CHARS = 140;

/** The alert for a finished reply, or nothing when the boss stopped it themselves. */
export function alertFor(project: Project, reply: Reply, id: string): Alert | undefined {
  if (!reply.done || reply.cut || reply.handover) return undefined;
  const who = project.bot || project.team ? reply.who : projectLabel(project);
  const alert = (kind: AlertKind, title: string, body: string): Alert => ({ id, projectId: project.id, kind, title, body: clip(body) });
  const failed = reply.crew.filter((h) => h.status === "failed").length;
  if (reply.error || failed) return alert("needs", `${who} needs you`, reply.error ? firstSaid(reply.error) : `${failed} ${failed === 1 ? "employee" : "employees"} failed.`);
  const { text: words, ask } = splitAsk(reply.text);
  const text = words.trim();
  const last = lastSaid(text);
  if (project.bot) return alert("bot", `${who} replied`, last.endsWith("?") ? last : firstSaid(text) || "…");
  if (ask) return alert("question", `${who} has a question`, ask.question);
  if (last.endsWith("?")) return alert("question", `${who} has a question`, last);
  const done = project.team ? `${who} and the team are done` : `${who} is done`;
  return alert("done", done, firstSaid(text) || "Finished, with nothing to say.");
}

/** Markdown marks read badly in a notification. */
const plain = (line: string) => line.replace(/[*_`#>]+/g, "").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").trim();
const nonBlank = (lines: string[]) => plain(lines.find((l) => l.trim()) ?? "");
const firstSaid = (text: string) => nonBlank(text.split("\n"));
const lastSaid = (text: string) => nonBlank(text.split("\n").reverse());
const clip = (text: string) => (text.length > BODY_CHARS ? `${text.slice(0, BODY_CHARS - 1)}…` : text);
