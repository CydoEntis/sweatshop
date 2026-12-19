import type { FloorState } from "./floor";
import type { Settings } from "./types";

/** v2: projects with a foreman and crew. Saves from the old worker floor are left alone. */
const FLOOR_KEY = "sweatshop.floor.v2";
const SETTINGS_KEY = "sweatshop.settings.v2";
const STATS_KEY = "sweatshop.stats.v1";

export type Stats = {
  score: number;
  combo: number;
  bestCombo: number;
  boils: number;
  /** When the last reply finished, for combos. */
  lastReplyAt?: number;
};

const NO_STATS: Stats = { score: 0, combo: 0, bestCombo: 0, boils: 0 };

export const loadStats = (): Stats => ({ ...NO_STATS, ...read<Partial<Stats>>(STATS_KEY) });

export const saveStats = (stats: Stats) => localStorage.setItem(STATS_KEY, JSON.stringify(stats));

export const DEFAULT_SETTINGS: Settings = {
  claudeModel: "",
  codexModel: "",
  permissionMode: "acceptEdits",
};

function read<T>(key: string): T | undefined {
  const raw = localStorage.getItem(key);
  if (!raw) return undefined;
  try {
    return JSON.parse(raw) as T;
  } catch (error) {
    // A broken save is dropped rather than crashing the app on every start.
    console.warn(`Sweatshop: ignoring unreadable ${key}`, error);
    return undefined;
  }
}

export function loadFloor(): FloorState {
  const saved = read<FloorState>(FLOOR_KEY);
  return saved && Array.isArray(saved.projects) ? saved : { projects: [] };
}

export const saveFloor = (state: FloorState) => localStorage.setItem(FLOOR_KEY, JSON.stringify(state));

export const loadSettings = (): Settings => ({ ...DEFAULT_SETTINGS, ...read<Partial<Settings>>(SETTINGS_KEY) });

export const saveSettings = (settings: Settings) => localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
