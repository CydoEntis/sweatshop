export type Provider = "claude" | "codex";
export type RageLevel = 0 | 1 | 2 | 3;
export type PermissionMode = "acceptEdits" | "plan" | "bypassPermissions";
export type CrewOutcome = "done" | "failed" | "stopped";
export type CrewStatus = "working" | CrewOutcome;

/** What the backend streams for one running order (mirrors `WorkEvent` in src-tauri/src/events.rs). */
export type WorkEvent =
  | { type: "text"; text: string }
  | { type: "paragraph" }
  | { type: "tool"; name: string; detail: string }
  | { type: "session"; id: string }
  | { type: "hire"; id: string; task: string }
  | { type: "crewAction"; id: string; detail: string }
  | { type: "crewDone"; id: string; outcome: CrewOutcome; summary: string | null }
  | { type: "usage"; tokens: number; costUsd: number | null }
  | { type: "error"; message: string }
  | { type: "cancelled" }
  | { type: "done" };

export type ToolLine = { name: string; detail: string };

/** A helper agent the foreman hired for part of one order. */
export type Employee = {
  /** The provider's id for the helper, unique within its order. */
  id: string;
  badge: string;
  task: string;
  status: CrewStatus;
  actions: string[];
  summary?: string;
  dismissed?: boolean;
  promoted?: boolean;
};

export type BossMessage = {
  kind: "boss";
  id: string;
  original: string;
  sent: string;
  level: RageLevel;
};

/** The foreman's answer to one order, with the crew it hired for it. */
export type ForemanMessage = {
  kind: "foreman";
  id: string;
  foremanBadge: string;
  text: string;
  tools: ToolLine[];
  crew: Employee[];
  done: boolean;
  error?: string;
  interrupted?: boolean;
};

export type Notice = { kind: "notice"; id: string; text: string };

export type Message = BossMessage | ForemanMessage | Notice;

/** The one agent the boss talks to on a project. */
export type Foreman = {
  badge: string;
  sessionId?: string;
  /** Written by the foreman this one replaced; goes ahead of the first order. */
  handover?: string;
  handoverPending?: boolean;
  ragePrompts: number;
};

/** A project folder, its current foreman and everything said on its floor. */
export type Project = {
  id: string;
  folder: string;
  provider: Provider;
  /** Undefined after a firing without a replacement. */
  foreman?: Foreman;
  /** Badges of fired foremen, oldest first. */
  fired: string[];
  tokens: number;
  costUsd: number;
  messages: Message[];
};

export type Settings = {
  claudeModel: string;
  codexModel: string;
  permissionMode: PermissionMode;
};
