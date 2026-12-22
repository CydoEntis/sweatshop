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
const what = (key: string) => WHAT[key] ?? (key.startsWith(FLOOR_KEY) ? WHAT[FLOOR_KEY] : "recent picks");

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

function write(key: string, value: unknown, onFail?: () => void) {
  // The next save tries again; the card counts the repeats instead of stacking them.
  writeSave(key, JSON.stringify(value), (error) => {
    onFail?.();
    reportError(`Couldn't save your ${what(key)}`, error);
  });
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

/**
 * While one chat streams, only that project is written, in its own file beside the floor's. The floor's
 * own save stays whole and readable by older versions; its `saveToken` says which project saves are
 * newer than it, so a project save from before the last whole write is never read back over it.
 */
type FloorSave = FloorState & { saveToken?: string };
type ProjectSave = { token: string; project: Project };
const projectKey = (id: string) => `${FLOOR_KEY}.p.${id}`;
/** Ids that can be a file's name; anything else makes the whole floor save instead. */
const FILE_SAFE_ID = /^[A-Za-z0-9._-]{1,40}$/;

/** What the last whole save held, and which project saves have been written since. */
let written: { token: string; ids: string; selectedId?: string; projects: Map<string, Project> } | undefined;

/** A write that failed is tried again, whole, by the next save. */
const forgetWritten = () => {
  written = undefined;
};

/** A damaged project is left out rather than taking the whole floor down with it. */
export function loadFloor(): FloorState {
  const saved = read<FloorSave>(FLOOR_KEY);
  if (!saved || !Array.isArray(saved.projects)) return { projects: [] };
  const projects = saved.projects.filter(looksLikeProject).map((p) => newerSave(p, saved.saveToken));
  const lost = saved.projects.length - projects.length;
  if (lost) reportError(`${lost === 1 ? "A saved project was" : `${lost} saved projects were`} damaged, so Sweatshop left ${lost === 1 ? "it" : "them"} out`);
  const { saveToken: _, ...floor } = saved;
  return { ...floor, projects };
}

function newerSave(project: Project, token: string | undefined): Project {
  const raw = token ? readSave(projectKey(project.id)) : null;
  if (!raw) return project;
  try {
    const own = JSON.parse(raw) as ProjectSave;
    return own.token === token && looksLikeProject(own.project) && own.project.id === project.id ? own.project : project;
  } catch {
    return project;
  }
}

/** `whole`: the window is closing, so the floor's own save is brought up to date for older versions too. */
export function saveFloor(state: FloorState, whole = false) {
  const ids = state.projects.map((p) => p.id).join("\n");
  const same = written?.ids === ids && written.selectedId === state.selectedId;
  if (whole || !written || !same || !state.projects.every((p) => FILE_SAFE_ID.test(p.id))) {
    const saveToken = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    written = { token: saveToken, ids, selectedId: state.selectedId, projects: new Map(state.projects.map((p) => [p.id, p])) };
    write(FLOOR_KEY, { ...state, saveToken }, forgetWritten);
    return;
  }
  const since = written;
  for (const project of state.projects) {
    if (since.projects.get(project.id) === project) continue;
    since.projects.set(project.id, project);
    write(projectKey(project.id), { token: since.token, project } satisfies ProjectSave, forgetWritten);
  }
}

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
