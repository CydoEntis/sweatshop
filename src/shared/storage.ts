import { effectsLevel } from "../features/rage/effects";
import { restoreProgress, type Progress } from "../features/achievements/achievements";
import type { Board } from "../features/achievements/brag";
import { readRoster, type Bot } from "../features/bots/bots";
import { onboardedFrom } from "../features/onboarding/setup";
import type { FloorState } from "../features/projects/floor";
import { DEFAULT_SIDE_VIEW } from "../features/projects/sideView";
import { errorText } from "./api";
import { logLine, reportError } from "./problems";
import { readSave, writeSave } from "./saves";
import type { Keys, Project, SandboxMode, Settings } from "./types";

/** v3: the floor redesign (shifts, helper sessions, per-project heat). Older saves are left alone. */
const FLOOR_KEY = "sweatshop.floor.v3";
const SETTINGS_KEY = "sweatshop.settings.v3";
const STATS_KEY = "sweatshop.stats.v2";
const BOTS_KEY = "sweatshop.bots.v1";
const ACHIEVEMENTS_KEY = "sweatshop.achievements.v1";
const RECENT_KEY = "sweatshop.recent.v1";
/** Recent folders on each machine, by the machine's id. */
const RECENT_FAR_KEY = "sweatshop.recentFar.v1";
const CLONE_INTO_KEY = "sweatshop.cloneInto.v1";
/** Starred models, as "provider:model". */
const FAV_MODELS_KEY = "sweatshop.favModels.v1";
/** Friends' brag codes and the name you go by on the board. */
const BOARD_KEY = "sweatshop.board.v1";
const MAX_RECENT = 6;

export type Stats = {
  score: number;
  streak: number;
  bestStreak: number;
  boils: number;
  /** When the foreman last replied (or was shut up), for streaks. */
  lastReplyAt: number;
  helpersHired: number;
  slips: number;
  foremenFired: number;
};

const NO_STATS: Stats = { score: 0, streak: 0, bestStreak: 0, boils: 0, lastReplyAt: 0, helpersHired: 0, slips: 0, foremenFired: 0 };

export const DEFAULT_KEYS: Keys = { palette: "Mod+K", newProject: "Mod+N", shutUp: "Escape", floor: "Mod+J", voice: "Mod+Shift+M", send: "enter" };

const DEFAULT_SETTINGS: Settings = {
  permissionMode: "acceptEdits",
  sound: false,
  effects: "high",
  shake: true,
  words: true,
  popups: true,
  keys: DEFAULT_KEYS,
  machines: [],
  copyOnSelect: true,
  compactRemind: 85,
  notify: { inApp: true, spot: "tr", kinds: { needs: true, done: true, bot: true, achievement: true }, staySecs: 9, desktop: true, sound: true },
  voice: { on: true, shoutCaps: true },
  updateChannel: "stable",
  agent: "claude",
  onboarded: false,
  setupStep: 0,
  theme: "soot",
  uiScale: 1,
  font: "inter",
  chatSize: 15,
  chatWidth: "normal",
  sideView: DEFAULT_SIDE_VIEW,
  sandbox: "off",
  phaseColors: {},
};

/** What each save holds, in the boss's words, for "Couldn't save your …". */
const WHAT: Record<string, string> = {
  [FLOOR_KEY]: "projects and chats",
  [SETTINGS_KEY]: "settings",
  [STATS_KEY]: "score",
  [BOTS_KEY]: "bots",
  [ACHIEVEMENTS_KEY]: "achievements",
};
const what = (key: string) => WHAT[key] ?? "recent picks";

function read<T>(key: string): T | undefined {
  const raw = readSave(key);
  if (!raw) return undefined;
  try {
    return JSON.parse(raw) as T;
  } catch (error) {
    // The next save writes over it, so the broken text is kept aside for anyone recovering it.
    keepBroken(key, raw);
    reportError(`Your saved ${what(key)} couldn't be read, so Sweatshop started them fresh`, error);
    return undefined;
  }
}

function keepBroken(key: string, raw: string) {
  writeSave(`${key}.broken`, raw, (error) => logLine(`couldn't keep the broken ${key}: ${errorText(error)}`));
}

function write(key: string, value: unknown) {
  // The next save tries again; the card counts the repeats instead of stacking them.
  writeSave(key, JSON.stringify(value), (error) => reportError(`Couldn't save your ${what(key)}`, error));
}

/** The roster; a first launch starts with the starter bots. */
export const loadBots = (): Bot[] => readRoster(read<unknown>(BOTS_KEY)) ?? [];
export const saveBots = (bots: Bot[]) => write(BOTS_KEY, bots);

export const loadStats = (): Stats => ({ ...NO_STATS, ...read<Partial<Stats>>(STATS_KEY) });
export const saveStats = (stats: Stats) => write(STATS_KEY, stats);

export const loadProgress = (): Progress => restoreProgress(read<Partial<Progress>>(ACHIEVEMENTS_KEY));
export const saveProgress = (progress: Progress) => write(ACHIEVEMENTS_KEY, progress);

const looksLikeProject = (p: unknown): p is Project =>
  typeof p === "object" && p !== null && typeof (p as Project).id === "string" && Array.isArray((p as Project).messages);

/** A damaged project is left out rather than taking the whole floor down with it. */
export function loadFloor(): FloorState {
  const saved = read<FloorState>(FLOOR_KEY);
  if (!saved || !Array.isArray(saved.projects)) return { projects: [] };
  const projects = saved.projects.filter(looksLikeProject);
  const lost = saved.projects.length - projects.length;
  if (lost) reportError(`${lost === 1 ? "A saved project was" : `${lost} saved projects were`} damaged, so Sweatshop left ${lost === 1 ? "it" : "them"} out`);
  return { ...saved, projects };
}
export const saveFloor = (state: FloorState) => write(FLOOR_KEY, state);

/** Saves from before a setting existed get its default. */
export function loadSettings(): Settings {
  const saved = read<Partial<Settings>>(SETTINGS_KEY) ?? {};
  const notify = { ...DEFAULT_SETTINGS.notify, ...saved.notify, kinds: { ...DEFAULT_SETTINGS.notify.kinds, ...saved.notify?.kinds } };
  return {
    ...DEFAULT_SETTINGS,
    ...saved,
    onboarded: onboardedFrom(saved),
    keys: { ...DEFAULT_KEYS, ...saved.keys },
    notify,
    voice: { ...DEFAULT_SETTINGS.voice, ...saved.voice },
    sideView: { ...DEFAULT_SIDE_VIEW, ...saved.sideView },
    machines: saved.machines ?? [],
    phaseColors: saved.phaseColors && typeof saved.phaseColors === "object" ? saved.phaseColors : {},
    sandbox: sandboxMode(saved.sandbox),
    effects: effectsLevel(saved.effects),
  };
}

/** Before the modes there was a switch: on meant the agent's own sandbox. */
function sandboxMode(saved: unknown): SandboxMode {
  if (saved === true) return "agent";
  return saved === "agent" || saved === "docker" ? saved : "off";
}
export const saveSettings = (settings: Settings) => write(SETTINGS_KEY, settings);

/** The folder first, then the others it pushed down, without repeats. */
const withRecent = (recent: string[], folder: string) => [folder, ...recent.filter((f) => f !== folder)].slice(0, MAX_RECENT);

export const loadRecent = (): string[] => read<string[]>(RECENT_KEY) ?? [];
export const rememberFolder = (folder: string) => write(RECENT_KEY, withRecent(loadRecent(), folder));

const loadRecentFar = (): Record<string, string[]> => read<Record<string, string[]>>(RECENT_FAR_KEY) ?? {};
export const loadRecentOn = (machineId: string): string[] => loadRecentFar()[machineId] ?? [];
export function rememberFolderOn(machineId: string, folder: string) {
  const all = loadRecentFar();
  write(RECENT_FAR_KEY, { ...all, [machineId]: withRecent(all[machineId] ?? [], folder) });
}

/** The folder new clones go in, once the boss has picked one. */
export const loadCloneInto = (): string | undefined => read<string>(CLONE_INTO_KEY);
export const saveCloneInto = (folder: string) => write(CLONE_INTO_KEY, folder);

export const loadFavModels = (): string[] => read<string[]>(FAV_MODELS_KEY) ?? [];
export const saveFavModels = (keys: string[]) => write(FAV_MODELS_KEY, keys);

export function loadBoard(): Board {
  const saved = read<Partial<Board>>(BOARD_KEY);
  return { me: typeof saved?.me === "string" ? saved.me : "", friends: Array.isArray(saved?.friends) ? saved.friends : [] };
}
export const saveBoard = (board: Board) => write(BOARD_KEY, board);
