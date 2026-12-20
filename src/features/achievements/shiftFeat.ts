import type { Project } from "../../shared/types";
import type { Feat } from "./achievements";

/** A finished shift: its crew and how many failed, at the level the order was sent at. */
export function shiftFeat(project: Project | undefined, replyId: string): Feat | undefined {
  const messages = project?.messages ?? [];
  const at = messages.findIndex((m) => m.id === replyId);
  const reply = messages[at];
  if (!reply || reply.kind !== "reply" || reply.handover || !reply.crew.length) return undefined;
  const order = messages.slice(0, at).findLast((m) => m.kind === "order");
  return {
    type: "shiftDone",
    helpers: reply.crew.length,
    failed: reply.crew.filter((h) => h.status === "failed").length,
    level: order?.kind === "order" ? order.level : 0,
  };
}
