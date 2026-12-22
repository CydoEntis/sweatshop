import type { SideView } from "../features/projects/sideView";
import type { ChatWidth, FontId, ThemeId } from "../features/settings/theme";
import type { BotLook } from "../features/bots/bots";
import type { Team } from "../features/bots/team";

export type Provider = "claude" | "codex";

/** A skill or command of the agent's own (not Sweatshop's), as it reports it. Codex needs the path. */
export type AgentSkill = { name: string; desc?: string; path?: string };
export type RageLevel = 0 | 1 | 2 | 3;
export type Effort = "low" | "medium" | "high" | "xhigh" | "max";
export type PermissionMode = "acceptEdits" | "auto" | "plan" | "bypassPermissions";
export type CrewOutcome = "done" | "failed" | "stopped" | "fired";
/**
 * "home" means sent home by the boss pressing Shut up; "stopped" means the agent reported it stopped
 * (or the run ended around it) without the boss asking; "slipped" means pink-slipped by the boss.
 */
export type HelperStatus = "working" | "done" | "failed" | "home" | "stopped" | "promoted" | "slipped";

/** What the backend streams for one running order (mirrors `WorkEvent` in src-tauri/src/events.rs). */
export type WorkEvent =
  | { type: "text"; text: string }
  | { type: "paragraph" }
  | { type: "tool"; name: string; detail: string }
  | { type: "session"; id: string }
  /** `badge` and `look` come with a bot from a team; the agents' own helpers get a random name. */
  | { type: "hire"; id: string; task: string; badge?: string; look?: BotLook }
  | { type: "crewAction"; id: string; detail: string }
  | { type: "crewDone"; id: string; outcome: CrewOutcome; summary: string | null; reason?: string | null }
  | { type: "crewStep"; id: string; callId: string; verb: string; target: string; diff: string[] }
  | { type: "crewStepDone"; id: string; callId: string; output: string | null; failed: boolean }
  | { type: "crewThought"; id: string; text: string }
  | { type: "crewTokens"; id: string; tokens: number }
  | { type: "usage"; tokens: number; costUsd: number | null }
  /** How full the conversation is: what the last request carried, and the model's window. */
  | { type: "context"; tokens: number | null; window: number | null }
  /** The agent shortened the conversation; the sizes are what it said, if it said. */
  | { type: "compacted"; before: number | null; after: number | null }
  /** The boss said something to the foreman while it worked, and it was handed over. */
  | { type: "said"; text: string; images: string[] }
  | { type: "error"; message: string }
  /** `lost`: the service stopped under it (a restart or a crash), not the boss. */
  | { type: "cancelled"; lost?: boolean }
  | { type: "done" };

/** One entry in a helper's session: something it said, or a tool call and its result. */
export type SessionEntry =
  | { kind: "thought"; text: string }
  | {
      kind: "step";
      callId: string;
      verb: string;
      target: string;
      diff: string[];
      output?: string;
      failed?: boolean;
      done: boolean;
    };

/** A helper agent the foreman hired for part of one order. */
export type Helper = {
  /** The provider's id for the helper, unique within its order. */
  id: string;
  badge: string;
  /** The foreman who hired them. */
  boss: string;
  task: string;
  status: HelperStatus;
  /** How the helper ended before any promotion or pink slip, for grades and waste. */
  outcome?: "done" | "failed" | "home" | "stopped";
  /** The agent's own words for why a stopped helper stopped; absent when it gave none. */
  reason?: string;
  /** The boss fired this helper while it worked; it ended as "home". */
  fired?: boolean;
  /** A fire is on its way and the helper hasn't stopped yet. */
  firing?: boolean;
  /** The foreman's run ended (or the service died) while this helper was still working. */
  cutOff?: boolean;
  /** What they're doing right now, in a line. */
  action?: string;
  log: SessionEntry[];
  tools: number;
  tokens: number;
  /** The token count before the latest update, and when each was seen, for the burn rate. */
  prevTokens: number;
  prevAt: number;
  tokensAt: number;
  startedAt: number;
  endedAt?: number;
  result?: string;
  /** A team bot's face; the agents' own helpers wear the hard hat. */
  look?: BotLook;
};

export type Mods = {
  swarm: number;
  max: boolean;
  mega: boolean;
  cook: boolean;
  overtime: boolean;
};

export const NO_MODS: Mods = { swarm: 0, max: false, mega: false, cook: false, overtime: false };

export type Order = {
  kind: "order";
  id: string;
  /** The boss's own words. */
  words: string;
  /** Exactly what the foreman received. */
  sent: string;
  /** The lines Sweatshop added around the boss's words. */
  added: string[];
  level: RageLevel;
  points: number;
  mult: number;
  mods: Mods;
  model: string;
  /** Paths of pictures sent with the order. */
  images: string[];
  /** The files as they were before this order, when the project is a git repository. */
  checkpoint?: string;
  scrapped?: boolean;
  /** Said to the foreman while it worked, with no shift of its own: nothing was scored or sent along with it. */
  live?: boolean;
};

/** One file a shift changed; the counts are null for a binary file and missing in older saves. */
export type ChangedFile = { path: string; gone: boolean; new?: boolean; added?: number | null; removed?: number | null };

/** The foreman's answer to one order, with the crew it hired: one shift on the floor. */
export type Reply = {
  kind: "reply";
  id: string;
  who: string;
  text: string;
  tools: { name: string; detail: string }[];
  /** Where in `text` each run of tool calls began, so the words before them can be told from the answer after. Older saves lack it. */
  marks?: number[];
  crew: Helper[];
  done: boolean;
  error?: string;
  /** Stopped by Shut up or a firing before it finished. */
  cut?: boolean;
  /** Cut off because the service stopped under it (a restart or a crash), so it can be carried on. */
  lost?: boolean;
  /** How many helpers the order asked for, if it asked. */
  asked?: number;
  /** The shift's number on this floor. */
  shift: number;
  /** The id of the working reply this one answers on the side: the foreman's answer to a message sent mid-shift. */
  asideOf?: string;
  title: string;
  scrapped?: boolean;
  /** The order behind this reply was Sweatshop asking a fired foreman for a handover note. */
  handover?: boolean;
  /** The order behind this reply was a compaction of the chat's session. */
  compact?: boolean;
  /** The chat's session was shortened during this reply, with its size before and after when known. */
  compacted?: { before?: number; after?: number };
  /** The agent the foreman ran on for this reply; older saves don't say. */
  provider?: Provider;
  /** When the order went in and when the foreman finished, for the sidebar's clock. Older saves have neither. */
  startedAt?: number;
  endedAt?: number;
  /** The files the shift changed, from the repository's top folder. */
  changed?: {
    top: string;
    files: ChangedFile[];
    more: boolean;
    /** The checkpoints before and after the order, to show each file's diff. Older replies lack them. */
    before?: string;
    after?: string;
  };
  /** How many of the foreman job's recorded events this reply has taken in, so a reopened window
   * asks the background service only for the rest. */
  seen?: number;
};

export type SysLine = { kind: "sys"; id: string; text: string };
export type Card = { kind: "card"; id: string; title: string; text: string; color: string };
export type Stopped = { kind: "stopped"; id: string; text: string };
export type Slip = { kind: "slip"; id: string; who: string; at: string };
export type Handover = { kind: "handover"; id: string; mode: "got" | "sent"; from: string; to: string; text: string };

export type Message = Order | Reply | SysLine | Card | Stopped | Slip | Handover;

/** The one agent the boss talks to on a project. */
export type Foreman = {
  badge: string;
  sessionId?: string;
  /** Written by the foreman this one replaced; goes ahead of the first order. */
  handover?: string;
  handoverPending?: boolean;
  /** The note is Sweatshop's recap of the chat, because the boss switched the foreman to another agent. */
  recap?: boolean;
  /** Orders at Livid or worse: past ten, the foreman starts tapping SOS. */
  shouts: number;
  /** This session has been told how to ask the boss a question with choices. */
  asks?: boolean;
};

export type BranchPlan = {
  /** "stay" leaves the folder on whatever branch it's on. */
  mode: "stay" | "new" | "existing";
  branch: string;
  pull: boolean;
  worktree: boolean;
};

/** A project folder, its current foreman and everything said on its floor. */
export type Project = {
  id: string;
  name: string;
  /** Where the foreman works: the project folder, its worktree, or a scratch folder. */
  folder: string;
  /** The folder the boss picked, before any worktree. */
  root: string;
  noProject: boolean;
  /** A chat with this bot: it runs in the bot's own folder, as the bot. */
  bot?: string;
  /** A bot team runs this project: the PM is the foreman and hands tasks to the bots. */
  team?: Team;
  /** Each team bot's own session in this project, so it remembers earlier rounds. */
  teamSessions?: Record<string, string>;
  provider: Provider;
  /** Empty means the provider's own default. */
  model: string;
  effort?: Effort;
  /** This chat's permission mode; unset follows Settings. */
  permissionMode?: PermissionMode;
  branch: BranchPlan;
  /** The branch the folder was on when it was picked. */
  currentBranch?: string;
  branches: string[];
  isRepo: boolean;
  /** Not started yet: the pickers are still open above the message box. */
  fresh: boolean;
  foreman?: Foreman;
  /** Badges of fired foremen, newest first. */
  fired: string[];
  /** The foremen's own tokens; helpers' tokens live on each helper. */
  tokens: number;
  costUsd: number;
  /** How full the session's context is, from the agent's last request; gone when the session is. */
  context?: { tokens: number; window?: number };
  /** The reply whose "this chat is nearly full" note the boss put away. */
  remindedAt?: string;
  messages: Message[];
  warned: boolean;
  depts: boolean;
  /** What the boss was typing and hadn't sent, kept when they switch away. */
  draft?: string;
  /** The boss named it themselves, so picking a folder doesn't rename it. */
  renamed?: boolean;
  /** The computer the project lives on, over ssh; none means this one. */
  machine?: Machine;
  /** How the foreman is fenced in, picked when the session starts. Older sessions have none: off. */
  sandbox?: SandboxMode;
};

/** Off; the agent's own sandbox (Claude Code's, or Codex's, which is on anyway); or a Docker box. */
export type SandboxMode = "off" | "agent" | "docker";

/** How much of the fire, shaking and stamping to show. "off" is the same as reduced motion. */
export type EffectsLevel = "off" | "low" | "medium" | "high" | "extreme";

/** Shortcuts as "Mod+N" (Ctrl, or Cmd on a Mac), "Escape", "Alt+Shift+F". */
export type Keys = {
  /** Opens the command palette. */
  palette: string;
  newProject: string;
  shutUp: string;
  floor: string;
  /** Starts and stops a voice order. */
  voice: string;
  /** Enter sends and Shift+Enter is a new line, or the other way round with Ctrl/Cmd+Enter. */
  send: "enter" | "modEnter";
};

/** Stable releases, or a build of the latest code every night. */
export type UpdateChannel = "stable" | "nightly";

/** Voice orders: the mic button, and whether a yelled order comes out in capitals. */
export type VoiceSettings = { on: boolean; shoutCaps: boolean };

/** Another computer the boss can reach with ssh. */
export type Machine = { id: string; name: string; host: string; port?: number };

export type Settings = {
  permissionMode: PermissionMode;
  sound: boolean;
  effects: EffectsLevel;
  shake: boolean;
  /** The big stamped words: SHUT UP, FIRED, banners. */
  words: boolean;
  /** Bonus lines popping up beside the chat after each order. */
  popups: boolean;
  keys: Keys;
  machines: Machine[];
  /** Selecting text outside the message box copies it, like a terminal. */
  copyOnSelect: boolean;
  /** A full chat suggests compacting at this percent; 0 never does. */
  compactRemind: number;
  /** How the boss hears that a project or bot they aren't looking at needs them. */
  notify: Notify;
  /** Talking orders into the message box. */
  voice: VoiceSettings;
  updateChannel: UpdateChannel;
  /** The agent a new project's foreman starts as. */
  agent: Provider;
  /** The first-run screen has been through. */
  onboarded: boolean;
  /** The furthest first-run step reached, so closing the window mid-setup resumes there. */
  setupStep: number;
  theme: ThemeId;
  /** How big everything is drawn, as a zoom factor. */
  uiScale: number;
  font: FontId;
  /** Chat text size in pixels. */
  chatSize: number;
  /** How wide the chat and message box may get. */
  chatWidth: ChatWidth;
  /** How the sidebar groups and sorts projects. */
  sideView: SideView;
  /** How new sessions are fenced in, until changed in the new session's pickers. */
  sandbox: SandboxMode;
  /** The factory floor's colour for each phase, as #rrggbb by phase id; a phase left out follows the theme. */
  phaseColors: Record<string, string>;
};

/** Where notification cards sit: top or bottom, then left, middle or right. */
export type ToastSpot = "tl" | "tc" | "tr" | "bl" | "bc" | "br";
/** The kinds of notification card, each with its own switch. */
export type ToastKind = "needs" | "done" | "bot" | "achievement";

export type Notify = {
  /** Cards in the window. */
  inApp: boolean;
  spot: ToastSpot;
  kinds: Record<ToastKind, boolean>;
  /** How long a card stays; 0 keeps it until it's closed. */
  staySecs: number;
  /** The system's notifications and a flashing taskbar icon, while Sweatshop is in the background. */
  desktop: boolean;
  sound: boolean;
};
