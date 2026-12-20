import type { Stats } from "../../shared/storage";
import { rankFor } from "../rage/score";
import { achievement, ACHIEVEMENTS, standing, TIER_POINTS, type Progress } from "./achievements";

/**
 * A boss's standing, small enough to paste as a code. Friends swap codes to build a board on
 * their own computers; there's no server, so nothing checks a code is honest. The board says so.
 */
export type Brag = {
  v: 1;
  name: string;
  score: number;
  level: number;
  rank: string;
  got: number;
  points: number;
  /** The hardest achievements earned, by id, hardest first. */
  best: string[];
  bestStreak: number;
  boils: number;
  yells: number;
  fired: number;
  /** When the code was made. */
  at: number;
};

export type Board = { me: string; friends: Brag[] };

const CODE_PREFIX = "SWEAT-";
const MAX_NAME = 24;
const MAX_CODE = 2000;
const BEST_SHOWN = 3;
/** Past any honest number (and any time in milliseconds), so a joke can't break the board. */
const MAX_NUMBER = 1e15;
const MAX_FRIENDS = 100;

export function bragOf(name: string, progress: Progress, stats: Stats, at = Date.now()): Brag {
  const stand = standing(progress, new Date(at));
  const rank = rankFor(stats.score);
  const best = [...stand.got].sort((a, b) => TIER_POINTS[b.tier] - TIER_POINTS[a.tier] || (progress.unlocked[a.id] ?? 0) - (progress.unlocked[b.id] ?? 0)).slice(0, BEST_SHOWN);
  return {
    v: 1,
    name: cleanName(name),
    score: stats.score,
    level: rank.level,
    rank: rank.name,
    got: stand.got.length,
    points: stand.points,
    best: best.map((a) => a.id),
    bestStreak: stats.bestStreak,
    boils: stats.boils,
    yells: progress.counts.yells,
    fired: stats.foremenFired,
    at,
  };
}

export function cleanName(name: string): string {
  return (
    [...name.trim()]
      .filter((c) => c >= " " && c !== "\u007f")
      .join("")
      .slice(0, MAX_NAME) || "A boss"
  );
}

const toBase64Url = (text: string) =>
  btoa(String.fromCharCode(...new TextEncoder().encode(text)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
const fromBase64Url = (code: string) => new TextDecoder().decode(Uint8Array.from(atob(code.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)));

export const encodeBrag = (b: Brag) => CODE_PREFIX + toBase64Url(JSON.stringify(b));

const count = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= MAX_NUMBER ? Math.floor(v) : undefined);

/** A friend's code back into their standing, or why it isn't one. Only known fields are kept. */
export function decodeBrag(code: string): Brag | string {
  const text = code.trim();
  if (!text.startsWith(CODE_PREFIX) || text.length > MAX_CODE) return "That isn't a Sweatshop code: it starts with SWEAT-.";
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(fromBase64Url(text.slice(CODE_PREFIX.length))) as Record<string, unknown>;
  } catch {
    return "That code is broken: copy the whole thing again.";
  }
  const numbers = {
    score: count(raw.score),
    level: count(raw.level),
    got: count(raw.got),
    points: count(raw.points),
    bestStreak: count(raw.bestStreak),
    boils: count(raw.boils),
    yells: count(raw.yells),
    fired: count(raw.fired),
    at: count(raw.at),
  };
  if (raw.v !== 1 || typeof raw.name !== "string" || Object.values(numbers).some((n) => n === undefined)) return "That code is from another version of Sweatshop, or was changed.";
  const n = numbers as Record<keyof typeof numbers, number>;
  const best = Array.isArray(raw.best) ? raw.best.filter((id): id is string => typeof id === "string" && Boolean(achievement(id))).slice(0, BEST_SHOWN) : [];
  return { v: 1, name: cleanName(raw.name), rank: rankFor(n.score).name, best, ...n, level: rankFor(n.score).level, got: Math.min(n.got, ACHIEVEMENTS.length) };
}

/** Adds or updates a friend; the newer code for the same name wins. */
export function addFriend(board: Board, b: Brag): Board {
  const same = (f: Brag) => f.name.toLowerCase() === b.name.toLowerCase();
  const old = board.friends.find(same);
  if (old && old.at > b.at) return board;
  return { ...board, friends: [b, ...board.friends.filter((f) => !same(f))].slice(0, MAX_FRIENDS) };
}

export const removeFriend = (board: Board, name: string): Board => ({ ...board, friends: board.friends.filter((f) => f.name !== name) });

/** Everyone on the board, you included, highest score first. */
export function ranked(me: Brag, friends: Brag[]): { b: Brag; you: boolean }[] {
  return [{ b: me, you: true }, ...friends.filter((f) => f.name.toLowerCase() !== me.name.toLowerCase()).map((b) => ({ b, you: false }))].sort((x, y) => y.b.score - x.b.score);
}
