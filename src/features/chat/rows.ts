import type { Message, Project } from "../../shared/types";

/**
 * Whether a chat row would draw the same as last time. A reply that is streaming changes the whole
 * project on every update, but only its own message and the project's few settings a message reads
 * (the agent, the folder paths are shortened against, the departments, the machine); every message
 * before it is the same object as before. Without this each update redraws all of them.
 */
export function sameRow<T extends { m: Message; last: boolean; project: Project }>(before: T, after: T): boolean {
  if (before.m !== after.m || before.last !== after.last) return false;
  const [a, b] = [before.project, after.project];
  if (a.provider !== b.provider || a.folder !== b.folder || a.depts !== b.depts || a.machine !== b.machine) return false;
  const keys = (row: T) => Object.keys(row).filter((k) => k !== "m" && k !== "last" && k !== "project");
  const [ka, kb] = [keys(before), keys(after)];
  const [ra, rb] = [before as Record<string, unknown>, after as Record<string, unknown>];
  return ka.length === kb.length && ka.every((k) => ra[k] === rb[k]);
}
