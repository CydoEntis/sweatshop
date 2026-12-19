import type {
  BossMessage,
  Message,
  Provider,
  Reply,
  SwarmCard,
  Worker,
  WorkEvent,
} from "./types";

/** Livid and above count towards the SOS easter egg. */
const RAGE_COUNTS_FROM = 2;
/** After this many shouted prompts a worker starts tapping SOS on the desk. */
export const SOS_AFTER = 10;
const MAX_MESSAGES_KEPT = 300;

export type FloorState = { workers: Worker[]; selectedId?: string };

export type Target = { workerId: string; replyId: string; cardId?: string };

export type FloorAction =
  | { type: "hire"; worker: Worker; notice?: string }
  | { type: "select"; workerId: string }
  | { type: "assign"; workerId: string; boss: BossMessage; replyId: string; cards?: number }
  | { type: "event"; target: Target; event: WorkEvent }
  | { type: "notice"; workerId: string; text: string }
  | { type: "fire"; workerId: string }
  | { type: "promote"; workerId: string; replyId: string; cardId: string }
  | { type: "toggleEmployeeOfTheMonth"; workerId: string }
  | { type: "handoverSent"; workerId: string };

let counter = 0;
export const newId = (prefix: string) =>
  `${prefix}-${Date.now().toString(36)}${(counter++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

const emptyReply = (): Reply => ({ text: "", tools: [], done: false });

export function newWorker(provider: Provider, options: { folder?: string; handover?: string } = {}): Worker {
  return {
    id: newId("w"),
    badge: String(1000 + Math.floor(Math.random() * 9000)),
    provider,
    folder: options.folder,
    handover: options.handover,
    handoverPending: provider === "claude" && Boolean(options.handover),
    fired: false,
    employeeOfTheMonth: false,
    ragePrompts: 0,
    tokens: 0,
    costUsd: 0,
    messages: [],
  };
}

function applyEvent(reply: Reply, event: WorkEvent): Reply {
  switch (event.type) {
    case "text":
      return { ...reply, text: reply.text + event.text };
    case "paragraph":
      return reply.text && !reply.text.endsWith("\n") ? { ...reply, text: reply.text + "\n\n" } : reply;
    case "tool":
      return { ...reply, tools: [...reply.tools, { name: event.name, detail: event.detail, subagent: event.subagent }] };
    case "error":
      return { ...reply, error: reply.error ? `${reply.error}\n${event.message}` : event.message };
    case "cancelled":
      return { ...reply, done: true, interrupted: true };
    case "done":
      return { ...reply, done: true };
    case "session":
    case "usage":
      return reply;
  }
}

function updateMessage(messages: Message[], target: Target, event: WorkEvent): Message[] {
  return messages.map((m) => {
    if (m.id !== target.replyId) return m;
    if (m.kind === "worker") return { ...m, ...applyEvent(m, event) };
    if (m.kind === "swarm" && target.cardId) {
      return {
        ...m,
        cards: m.cards.map((c): SwarmCard => (c.id === target.cardId ? { ...c, ...applyEvent(c, event) } : c)),
      };
    }
    return m;
  });
}

function mapWorker(state: FloorState, id: string, change: (w: Worker) => Worker): FloorState {
  return { ...state, workers: state.workers.map((w) => (w.id === id ? change(w) : w)) };
}

const keepRecent = (messages: Message[]) => messages.slice(-MAX_MESSAGES_KEPT);

export function floorReducer(state: FloorState, action: FloorAction): FloorState {
  switch (action.type) {
    case "hire": {
      const worker = action.notice
        ? { ...action.worker, messages: [{ kind: "notice" as const, id: newId("n"), text: action.notice }] }
        : action.worker;
      return { workers: [...state.workers, worker], selectedId: worker.id };
    }
    case "select":
      return { ...state, selectedId: action.workerId };
    case "assign":
      return mapWorker(state, action.workerId, (w) => {
        const reply: Message =
          action.cards && action.cards > 1
            ? {
                kind: "swarm",
                id: action.replyId,
                cards: Array.from({ length: action.cards }, (_, i) => ({ id: String(i), ...emptyReply() })),
              }
            : { kind: "worker", id: action.replyId, ...emptyReply() };
        return {
          ...w,
          ragePrompts: w.ragePrompts + (action.boss.level >= RAGE_COUNTS_FROM ? 1 : 0),
          messages: keepRecent([...w.messages, action.boss, reply]),
        };
      });
    case "event":
      return mapWorker(state, action.target.workerId, (w) => {
        const { event } = action;
        return {
          ...w,
          sessionId: event.type === "session" ? event.id : w.sessionId,
          tokens: event.type === "usage" ? w.tokens + event.tokens : w.tokens,
          costUsd: event.type === "usage" && event.costUsd != null ? w.costUsd + event.costUsd : w.costUsd,
          messages: updateMessage(w.messages, action.target, event),
        };
      });
    case "notice":
      return mapWorker(state, action.workerId, (w) => ({
        ...w,
        messages: keepRecent([...w.messages, { kind: "notice", id: newId("n"), text: action.text }]),
      }));
    case "fire":
      return mapWorker(state, action.workerId, (w) => ({ ...w, fired: true, employeeOfTheMonth: false }));
    case "promote":
      return mapWorker(state, action.workerId, (w) => ({
        ...w,
        messages: w.messages.map((m) =>
          m.kind === "swarm" && m.id === action.replyId ? { ...m, promotedId: action.cardId } : m,
        ),
      }));
    case "toggleEmployeeOfTheMonth":
      return {
        ...state,
        workers: state.workers.map((w) => ({
          ...w,
          // Only one employee of the month at a time.
          employeeOfTheMonth: w.id === action.workerId ? !w.employeeOfTheMonth : false,
        })),
      };
    case "handoverSent":
      return mapWorker(state, action.workerId, (w) => ({ ...w, handoverPending: false }));
  }
}

const replyBusy = (m: Message) =>
  (m.kind === "worker" && !m.done) || (m.kind === "swarm" && m.cards.some((c) => !c.done));

export const isWorking = (worker: Worker) => worker.messages.some(replyBusy);

/** Job ids of everything the worker still has running. */
export function runningJobs(worker: Worker): string[] {
  return worker.messages.flatMap((m) => {
    if (m.kind === "worker" && !m.done) return [m.id];
    if (m.kind === "swarm") return m.cards.filter((c) => !c.done).map((c) => jobId(m.id, c.id));
    return [];
  });
}

export const jobId = (replyId: string, cardId?: string) => (cardId === undefined ? replyId : `${replyId}:${cardId}`);

export const showsSos = (worker: Worker) => !worker.fired && worker.ragePrompts >= SOS_AFTER;

export type ChatTurn = { role: "system" | "user" | "assistant"; content: string };

/** The conversation as OpenAI's chat API wants it. A swarm counts as its promoted answer. */
export function chatHistory(worker: Worker): ChatTurn[] {
  const turns: ChatTurn[] = worker.handover
    ? [{ role: "system", content: `You replaced a fired worker. Their handover note:\n\n${worker.handover}` }]
    : [];
  for (const m of worker.messages) {
    if (m.kind === "boss") turns.push({ role: "user", content: m.sent });
    if (m.kind === "worker" && m.text.trim()) turns.push({ role: "assistant", content: m.text });
    if (m.kind === "swarm") {
      const chosen = m.cards.find((c) => c.id === m.promotedId) ?? m.cards.find((c) => c.text.trim());
      if (chosen?.text.trim()) turns.push({ role: "assistant", content: chosen.text });
    }
  }
  return turns;
}

export function totals(workers: Worker[]) {
  return workers.reduce(
    (sum, w) => ({
      tokens: sum.tokens + w.tokens,
      costUsd: sum.costUsd + w.costUsd,
      ragePrompts: sum.ragePrompts + w.ragePrompts,
    }),
    { tokens: 0, costUsd: 0, ragePrompts: 0 },
  );
}

/** Prefers the newest plain `gpt-N` model, else the first in the list. */
export function pickDefaultModel(models: string[]): string | undefined {
  const plain = models
    .map((id) => ({ id, version: /^gpt-(\d+(?:\.\d+)?)$/.exec(id)?.[1] }))
    .filter((m): m is { id: string; version: string } => m.version !== undefined)
    .sort((a, b) => Number(b.version) - Number(a.version));
  return plain[0]?.id ?? models[0];
}

/** After a restart nothing is running any more, so unfinished replies are marked cut off. */
export function restore(state: FloorState): FloorState {
  const stop = <R extends Reply>(r: R): R => (r.done ? r : { ...r, done: true, interrupted: true });
  return {
    ...state,
    workers: state.workers.map((w) => ({
      ...w,
      messages: w.messages.map((m) => {
        if (m.kind === "worker") return stop(m);
        if (m.kind === "swarm") return { ...m, cards: m.cards.map(stop) };
        return m;
      }),
    })),
  };
}
