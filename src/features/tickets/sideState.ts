import { readSave, writeSave } from "../../shared/saves";

const KEY = "sweatshop.tickets.side.v1";

/** Which tracker groups the boss folded in the sidebar, kept across restarts. */
export function loadShut(): string[] {
  try {
    const saved = JSON.parse(readSave(KEY) ?? "{}") as { shut?: unknown };
    return Array.isArray(saved.shut) ? saved.shut.filter((s): s is string => typeof s === "string") : [];
  } catch {
    return [];
  }
}

export const saveShut = (shut: readonly string[]) => writeSave(KEY, JSON.stringify({ shut }));

export const toggled = (shut: readonly string[], tracker: string): string[] =>
  shut.includes(tracker) ? shut.filter((s) => s !== tracker) : [...shut, tracker];
