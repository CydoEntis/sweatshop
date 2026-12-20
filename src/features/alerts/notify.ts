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
  const failed = reply.crew.filter((h) => h.status === "failed").length;
  const { text: words, ask } = splitAsk(reply.text);
  const text = words.trim();
  if (reply.error || failed) {
    const why = reply.error ? firstLine(reply.error) : `${failed} ${failed === 1 ? "helper" : "helpers"} failed.`;
    return { id, projectId: project.id, kind: "needs", title: `${who} needs you`, body: clip(why) };
  }
  const last = lastLine(text);
  if (project.bot) return { id, projectId: project.id, kind: "bot", title: `${who} replied`, body: clip(last.endsWith("?") ? last : firstLine(text) || "…") };
  if (ask) return { id, projectId: project.id, kind: project.bot ? "bot" : "question", title: `${who} has a question`, body: clip(ask.question) };
  if (last.endsWith("?")) return { id, projectId: project.id, kind: "question", title: `${who} has a question`, body: clip(last) };
  const done = project.team ? `${who} and the team are done` : `${who} is done`;
  return { id, projectId: project.id, kind: "done", title: done, body: clip(firstLine(text) || "Finished, with nothing to say.") };
}

const firstLine = (text: string) => plain(text.split("\n").find((l) => l.trim()) ?? "");
const lastLine = (text: string) => plain([...text.split("\n")].reverse().find((l) => l.trim()) ?? "");
/** Markdown marks read badly in a notification. */
const plain = (line: string) => line.replace(/[*_`#>]+/g, "").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").trim();
const clip = (text: string) => (text.length > BODY_CHARS ? `${text.slice(0, BODY_CHARS - 1)}…` : text);
