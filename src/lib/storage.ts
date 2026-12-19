import type { FloorState } from "./floor";
import type { Settings } from "./types";

const FLOOR_KEY = "sweatshop.floor.v1";
const SETTINGS_KEY = "sweatshop.settings.v1";

export const DEFAULT_SETTINGS: Settings = {
  chatModel: "",
  claudeModel: "",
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
  return saved && Array.isArray(saved.workers) ? saved : { workers: [] };
}

export const saveFloor = (state: FloorState) => localStorage.setItem(FLOOR_KEY, JSON.stringify(state));

export const loadSettings = (): Settings => ({ ...DEFAULT_SETTINGS, ...read<Partial<Settings>>(SETTINGS_KEY) });

export const saveSettings = (settings: Settings) => localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
