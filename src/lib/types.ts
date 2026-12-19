export type Provider = "claude" | "chatgpt";
export type RageLevel = 0 | 1 | 2 | 3;
export type PermissionMode = "acceptEdits" | "plan" | "bypassPermissions";

/** What the backend streams for one running job (mirrors `WorkEvent` in src-tauri/src/events.rs). */
export type WorkEvent =
  | { type: "text"; text: string }
  | { type: "paragraph" }
  | { type: "tool"; name: string; detail: string; subagent: boolean }
  | { type: "session"; id: string }
  | { type: "usage"; tokens: number; costUsd: number | null }
  | { type: "error"; message: string }
  | { type: "cancelled" }
  | { type: "done" };

export type ToolLine = { name: string; detail: string; subagent: boolean };

export type BossMessage = {
  kind: "boss";
  id: string;
  original: string;
  sent: string;
  level: RageLevel;
};

export type Reply = {
  text: string;
  tools: ToolLine[];
  done: boolean;
  error?: string;
  interrupted?: boolean;
};

export type WorkerMessage = { kind: "worker"; id: string } & Reply;

export type SwarmCard = { id: string } & Reply;

export type SwarmMessage = {
  kind: "swarm";
  id: string;
  cards: SwarmCard[];
  promotedId?: string;
};

export type Notice = { kind: "notice"; id: string; text: string };

export type Message = BossMessage | WorkerMessage | SwarmMessage | Notice;

export type Worker = {
  id: string;
  badge: string;
  provider: Provider;
  /** Claude Code workers run in a project folder. */
  folder?: string;
  sessionId?: string;
  /** Claude Code: sent ahead of the first prompt. ChatGPT: kept as the system message. */
  handover?: string;
  handoverPending?: boolean;
  fired: boolean;
  employeeOfTheMonth: boolean;
  ragePrompts: number;
  tokens: number;
  costUsd: number;
  messages: Message[];
};

export type Settings = {
  chatModel: string;
  claudeModel: string;
  permissionMode: PermissionMode;
};
