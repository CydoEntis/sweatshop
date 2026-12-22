import { pendingAsk } from "../chat/ask";
import { currentShift } from "../crew/crew";
import { foremanName, helperName } from "../crew/names";
import { NO_MODS, type Foreman, type Helper, type Message, type Order, type Project, type Provider, type Reply, type SandboxMode, type SessionEntry, type WorkEvent } from "../../shared/types";

const MAX_MESSAGES_KEPT = 400;
/** A helper's session keeps only its latest entries. */
const MAX_LOG_KEPT = 200;

export type FloorState = { projects: Project[]; selectedId?: string };

export type FloorAction =
  | { type: "add"; project: Project }
  | { type: "select"; projectId?: string }
  | { type: "patch"; projectId: string; patch: Partial<Project> }
  | { type: "foreman"; projectId: string; foreman: Foreman | undefined }
  | { type: "say"; projectId: string; message: Message }
  | { type: "order"; projectId: string; order: Order; reply: Reply }
  /** The git snapshot for an order, taken after the order is already on screen. */
  | { type: "checkpoint"; projectId: string; orderId: string; checkpoint: string }
  /** `logged`: the event came from the foreman job's record in the background service. */
  | { type: "event"; projectId: string; replyId: string; event: WorkEvent; now: number; logged?: boolean }
  | { type: "slip"; projectId: string; helperIds: string[] }
  | { type: "firing"; projectId: string; helperId: string; on: boolean }
  | { type: "promote"; projectId: string; helperId: string }
  | { type: "scrap"; projectId: string; orderId: string }
  | { type: "changed"; projectId: string; replyId: string; changed: Reply["changed"] }
  | { type: "remove"; projectId: string };

let counter = 0;
export const newId = (prefix: string) =>
  `${prefix}-${Date.now().toString(36)}${(counter++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

const newForeman = (handover?: string, taken: Iterable<string> = []): Foreman => ({
  badge: foremanName(taken),
  handover,
  handoverPending: Boolean(handover),
  shouts: 0,
});

/** A project fresh off the "+" button: nothing picked yet but its foreman's agent and sandbox. */
export function freshProject(provider: Provider = "claude", sandbox: SandboxMode = "off"): Project {
  return {
    id: newId("p"),
    name: "new-project",
    folder: "",
    root: "",
    noProject: false,
    provider,
    model: "",
    branch: { mode: "stay", branch: "", pull: false, worktree: false },
    branches: [],
    isRepo: false,
    fresh: true,
    sandbox,
    foreman: newForeman(),
    fired: [],
    tokens: 0,
    costUsd: 0,
    messages: [],
    warned: false,
    depts: false,
  };
}

export const sys = (text: string): Message => ({ kind: "sys", id: newId("s"), text });

export const card = (title: string, text: string, color: string): Message => ({
  kind: "card",
  id: newId("c"),
  title,
  text,
  color,
});

function newHelper(id: string, task: string, boss: string, now: number, taken: string[]): Helper {
  return {
    id,
    badge: helperName(taken),
    boss,
    task: task || "Helping out",
    status: "working",
    log: [],
    tools: 0,
    tokens: 0,
    prevTokens: 0,
    prevAt: now,
    tokensAt: now,
    startedAt: now,
  };
}

const addEntry = (log: SessionEntry[], entry: SessionEntry) => [...log, entry].slice(-MAX_LOG_KEPT);

/** A helper's turn ended; promotions and pink slips already handed out stay. */
function finish(h: Helper, outcome: NonNullable<Helper["outcome"]>, now: number, result?: string, why?: Pick<Helper, "reason" | "cutOff" | "fired">): Helper {
  if (h.outcome) return h;
  const keep = h.status === "promoted" || h.status === "slipped";
  return { ...h, ...why, firing: undefined, outcome, status: keep ? h.status : outcome, endedAt: now, result: result ?? h.result };
}

/** The boss pressed Shut up: the only way a helper is "sent home". */
const sendHome = (crew: Helper[], now: number) => crew.map((h) => (h.status === "working" ? finish(h, "home", now) : h));

export const CUT_OFF_REASON = "the foreman's run ended while it was still working";
export const LOST_REASON = "Sweatshop's background service stopped while it was still working";

/** The process really ended with no Shut up (it died, or was let go after hours of silence): helpers still working were cut off. A reply that merely finished while helpers run is not this; the run only ends when they do. */
const cutOff = (crew: Helper[], now: number, reason: string) =>
  crew.map((h) => (h.status === "working" ? finish(h, "stopped", now, undefined, { reason, cutOff: true }) : h));

function updateHelper(reply: Reply, id: string, change: (h: Helper) => Helper): Reply {
  return { ...reply, crew: reply.crew.map((h) => (h.id === id ? change(h) : h)) };
}

/** A run of tool calls starts here: note where, once per run, and only if words came before it. */
function markAt(reply: Reply): number[] | undefined {
  const at = reply.text.length;
  return at > (reply.marks?.at(-1) ?? 0) ? [...(reply.marks ?? []), at] : reply.marks;
}

export function applyEvent(reply: Reply, event: WorkEvent, now: number): Reply {
  switch (event.type) {
    case "text":
      return { ...reply, text: reply.text + event.text };
    case "paragraph":
      return reply.text && !reply.text.endsWith("\n") ? { ...reply, text: reply.text + "\n\n" } : reply;
    case "tool":
      return { ...reply, tools: [...reply.tools, { name: event.name, detail: event.detail }], marks: markAt(reply) };
    case "hire":
      if (reply.crew.some((h) => h.id === event.id)) return reply;
      return {
        ...reply,
        crew: [...reply.crew, { ...newHelper(event.id, event.task, reply.who, now, reply.crew.map((h) => h.badge)), ...(event.badge ? { badge: event.badge } : {}), ...(event.look ? { look: event.look } : {}) }],
      };
    case "crewAction":
      return updateHelper(reply, event.id, (h) => ({ ...h, action: event.detail }));
    case "crewStep":
      return updateHelper(reply, event.id, (h) => ({
        ...h,
        tools: h.tools + 1,
        action: event.target ? `${event.verb} · ${event.target}` : event.verb,
        log: addEntry(h.log, {
          kind: "step",
          callId: event.callId,
          verb: event.verb,
          target: event.target,
          diff: event.diff,
          done: false,
        }),
      }));
    case "crewStepDone":
      return updateHelper(reply, event.id, (h) => ({
        ...h,
        log: h.log.map((e) =>
          e.kind === "step" && e.callId === event.callId
            ? { ...e, done: true, failed: event.failed, output: event.output ?? undefined }
            : e,
        ),
      }));
    case "crewThought":
      return updateHelper(reply, event.id, (h) => {
        const last = h.log.at(-1);
        if (last?.kind === "thought" && last.text === event.text) return h;
        return { ...h, log: addEntry(h.log, { kind: "thought", text: event.text }) };
      });
    case "crewTokens":
      return updateHelper(reply, event.id, (h) =>
        event.tokens <= h.tokens
          ? h
          : { ...h, prevTokens: h.tokens, prevAt: h.tokensAt, tokens: event.tokens, tokensAt: now },
      );
    case "crewDone": {
      if (event.outcome === "fired") return updateHelper(reply, event.id, (h) => finish(h, "home", now, event.summary ?? undefined, { fired: true }));
      const outcome = event.outcome;
      const why = outcome === "stopped" ? { reason: event.reason ?? undefined } : undefined;
      return updateHelper(reply, event.id, (h) => finish(h, outcome, now, event.summary ?? undefined, why));
    }
    case "error":
      return { ...reply, error: reply.error ? `${reply.error}\n${event.message}` : event.message };
    case "cancelled":
      return { ...reply, done: true, cut: true, lost: event.lost || undefined, endedAt: now, crew: event.lost ? cutOff(reply.crew, now, LOST_REASON) : sendHome(reply.crew, now) };
    case "done":
      return { ...reply, done: true, endedAt: now, crew: cutOff(reply.crew, now, CUT_OFF_REASON) };
    case "compacted":
      return { ...reply, compacted: { before: event.before ?? undefined, after: event.after ?? undefined } };
    case "session":
    case "usage":
    case "context":
    case "said":
      return reply;
  }
}

function mapProject(state: FloorState, id: string, change: (p: Project) => Project): FloorState {
  return { ...state, projects: state.projects.map((p) => (p.id === id ? change(p) : p)) };
}

function mapReplies(project: Project, change: (r: Reply) => Reply): Project {
  return { ...project, messages: project.messages.map((m) => (m.kind === "reply" ? change(m) : m)) };
}

const keepRecent = (messages: Message[]) => messages.slice(-MAX_MESSAGES_KEPT);

/** The chat's context size, as this event leaves it. */
function contextAfter(now: Project["context"], event: WorkEvent): Project["context"] {
  if (event.type === "context") return { tokens: event.tokens ?? now?.tokens ?? 0, window: event.window ?? now?.window };
  if (event.type === "compacted") return event.after == null ? undefined : { tokens: event.after, window: now?.window };
  return now;
}

/** The foreman's answer to a message sent mid-shift, while it is still being given. */
const openAside = (p: Project, replyId: string) => p.messages.findLast((m): m is Reply => m.kind === "reply" && m.asideOf === replyId && !m.done);

/** What the foreman says while answering a message goes in the aside; the work reply carries on with the rest. */
const ASIDE_EVENTS: WorkEvent["type"][] = ["text", "paragraph", "tool"];
/** A turn's result ends the answer; so does the end of the order. */
const ASIDE_ENDS: WorkEvent["type"][] = ["usage", "done", "cancelled"];

/** The boss's message goes in as an order bubble, with an empty reply under it for the foreman's answer. */
function addAside(p: Project, replyId: string, event: Extract<WorkEvent, { type: "said" }>, now: number): Project {
  const main = p.messages.find((m): m is Reply => m.kind === "reply" && m.id === replyId);
  if (!main) return p;
  const n = p.messages.filter((m) => m.kind === "reply" && m.asideOf === replyId).length + 1;
  const order: Order = { kind: "order", id: `${replyId}~o${n}`, words: event.text, sent: event.text, added: [], level: 0, points: 0, mult: 1, mods: NO_MODS, model: p.model, images: event.images, live: true };
  const answer: Reply = { kind: "reply", id: `${replyId}~r${n}`, who: main.who, text: "", tools: [], crew: [], done: false, shift: main.shift, title: main.title, provider: main.provider, startedAt: now, asideOf: replyId };
  // Two messages in a row are answered together, so the first one's answer is over.
  const settled = p.messages.map((m) => (m.kind === "reply" && m.asideOf === replyId && !m.done ? { ...m, done: true, endedAt: now } : m));
  return { ...p, messages: keepRecent([...settled, order, answer]) };
}

/** A work event lands on its reply, and on the project's session and spend. */
function applyWork(p: Project, action: Extract<FloorAction, { type: "event" }>): Project {
  const { event } = action;
  const reply = p.messages.find((m): m is Reply => m.kind === "reply" && m.id === action.replyId);
  // A session belongs to the foreman who gave this reply, not to a replacement hired since.
  const ownsSession = event.type === "session" && p.foreman && reply?.who === p.foreman.badge;
  const aside = openAside(p, action.replyId);
  const into = aside && ASIDE_EVENTS.includes(event.type) ? aside.id : action.replyId;
  const ends = aside && ASIDE_ENDS.includes(event.type) ? aside.id : undefined;
  const base = event.type === "said" ? addAside(p, action.replyId, event, action.now) : p;
  const next = mapReplies(base, (r) => {
    if (r.id === ends) return applyEvent(r, event.type === "cancelled" ? event : { type: "done" }, action.now);
    if (r.id !== into && r.id !== action.replyId) return r;
    const after = r.id === into ? applyEvent(r, event, action.now) : r;
    return action.logged && r.id === action.replyId ? { ...after, seen: (r.seen ?? 0) + 1 } : after;
  });
  return {
    ...next,
    foreman: ownsSession && p.foreman ? { ...p.foreman, sessionId: event.id } : p.foreman,
    context: contextAfter(p.context, event),
    tokens: event.type === "usage" ? p.tokens + event.tokens : p.tokens,
    costUsd: event.type === "usage" && event.costUsd != null ? p.costUsd + event.costUsd : p.costUsd,
  };
}

/** Only helpers who already stopped working can be pink-slipped. */
const slip = (crew: Helper[], ids: string[]) => crew.map((h): Helper => (ids.includes(h.id) && h.status !== "working" ? { ...h, status: "slipped" } : h));

/** One employee of the month per shift: promoting a helper who did the job demotes the last one. */
function promote(crew: Helper[], id: string): Helper[] {
  return crew.map((h): Helper => {
    if (h.id === id && h.outcome === "done") return { ...h, status: "promoted" };
    return h.status === "promoted" ? { ...h, status: "done" } : h;
  });
}

/** Scraps an order, and the reply right after it. */
function scrapOrder(messages: Message[], orderId: string): Message[] {
  const at = messages.findIndex((m) => m.id === orderId);
  const replyNext = messages[at + 1]?.kind === "reply";
  return messages.map((m, i) => (i === at || (i === at + 1 && replyNext) ? { ...m, scrapped: true } : m));
}

export function floorReducer(state: FloorState, action: FloorAction): FloorState {
  switch (action.type) {
    case "add":
      return { projects: [action.project, ...state.projects], selectedId: action.project.id };
    case "select":
      return { ...state, selectedId: action.projectId };
    case "patch":
      return mapProject(state, action.projectId, (p) => ({ ...p, ...action.patch }));
    case "foreman":
      return mapProject(state, action.projectId, (p) => ({ ...p, foreman: action.foreman, context: action.foreman?.sessionId ? p.context : undefined }));
    case "say":
      return mapProject(state, action.projectId, (p) => ({ ...p, messages: keepRecent([...p.messages, action.message]) }));
    case "order":
      return mapProject(state, action.projectId, (p) => ({
        ...p,
        foreman: p.foreman && action.order.level >= 2 ? { ...p.foreman, shouts: p.foreman.shouts + 1 } : p.foreman,
        messages: keepRecent([...p.messages, action.order, action.reply]),
      }));
    case "checkpoint":
      return mapProject(state, action.projectId, (p) => ({ ...p, messages: p.messages.map((m) => (m.kind === "order" && m.id === action.orderId ? { ...m, checkpoint: action.checkpoint } : m)) }));
    case "event":
      return mapProject(state, action.projectId, (p) => applyWork(p, action));
    case "slip":
      return mapProject(state, action.projectId, (p) => mapReplies(p, (r) => ({ ...r, crew: slip(r.crew, action.helperIds) })));
    case "firing":
      return mapProject(state, action.projectId, (p) =>
        mapReplies(p, (r) => ({ ...r, crew: r.crew.map((h) => (h.id === action.helperId && h.status === "working" ? { ...h, firing: action.on || undefined } : h)) })),
      );
    case "promote":
      return mapProject(state, action.projectId, (p) => mapReplies(p, (r) => (r.crew.some((h) => h.id === action.helperId) ? { ...r, crew: promote(r.crew, action.helperId) } : r)));
    case "scrap":
      return mapProject(state, action.projectId, (p) => ({ ...p, messages: scrapOrder(p.messages, action.orderId) }));
    case "changed":
      return mapProject(state, action.projectId, (p) => mapReplies(p, (r) => (r.id === action.replyId ? { ...r, changed: action.changed } : r)));
    case "remove": {
      const projects = state.projects.filter((p) => p.id !== action.projectId);
      const selectedId = state.selectedId === action.projectId ? projects[0]?.id : state.selectedId;
      return { projects, selectedId };
    }
  }
}

/** A project nobody started and nothing was picked or typed for. */
/** A new project nobody has touched; a bot's chat is never one, though it starts just as empty. */
export const isBlankDraft = (p: Project) => p.fresh && !p.bot && !p.root && !p.noProject && !p.renamed && !p.draft?.trim();

/** What the sidebar calls a project: drafts are "New project" until something names them. */
export const projectLabel = (p: Project) => (p.fresh && !p.bot && !p.root && !p.noProject && !p.renamed ? "New project" : p.name);

/** The order the foreman is working on, if any. */
export const runningReply = (project: Project): Reply | undefined =>
  project.messages.find((m): m is Reply => m.kind === "reply" && !m.done && !m.asideOf);

export const isBusy = (project: Project) => runningReply(project) !== undefined;

/** The latest order that hasn't been scrapped, for /scrap. */
export const lastOrder = (project: Project): Order | undefined => project.messages.findLast((m): m is Order => m.kind === "order" && !m.scrapped && !m.live && Boolean(m.words));

/** The latest shift's reply; a handover note asked of a fired foreman isn't a shift. */
export const lastReply = (p: Project): Reply | undefined => p.messages.findLast((m): m is Reply => m.kind === "reply" && !m.handover && !m.asideOf);

/**
 * Who runs a project, as the boss reads it: a bot or a team's PM by name, otherwise just "the
 * foreman". A foreman's badge stays inside the app, to tell one foreman's work from the next.
 */
export function bossName(p: Pick<Project, "bot" | "team" | "foreman">, capital = false): string {
  if ((p.bot || p.team) && p.foreman) return p.foreman.badge;
  return capital ? "The foreman" : "the foreman";
}

/** The sidebar's headline for a project: the boss's own name for it, else what they last asked for. */
export function sessionTitle(p: Project): string {
  // A bot's chat is the bot's name, from its first hello.
  if (p.renamed || p.bot) return p.name;
  if (p.fresh) return DRAFT_TITLE;
  // Work on its own branch or worktree goes by the branch; otherwise by how the first order began.
  if (p.branch.mode === "new" || p.branch.worktree) {
    const branch = p.branch.branch.trim();
    if (branch) return branch;
  }
  const first = p.messages.find((m): m is Order => m.kind === "order" && !m.scrapped && Boolean(m.words.trim()));
  return first ? firstWords(first.words) : "No orders yet";
}

/** What an unsent project is called in the sidebar until it gets its first order. */
const DRAFT_TITLE = "Drafting";
const TITLE_WORDS = 6;
const TITLE_CHARS = 48;

/** The start of an order, short enough for a title. */
export function firstWords(text: string): string {
  const line = text.trim().split("\n")[0]?.trim() ?? "";
  const words = line.split(/\s+/);
  const short = words.slice(0, TITLE_WORDS).join(" ");
  const cut = short.length > TITLE_CHARS ? short.slice(0, TITLE_CHARS).trimEnd() : short;
  return cut.length < line.length ? `${cut.replace(/[\s.,;:!?-]+$/, "")}…` : cut;
}

/** Where the sidebar files a project: the ones that want the boss come first. */
export type SideBucket = "needs" | "working" | "idle";

export function sideBucket(p: Project): SideBucket {
  if (isBusy(p)) return "working";
  const failed = currentShift(p)?.crew.some((h) => h.status === "failed" || h.status === "stopped");
  return lastReply(p)?.error || failed || pendingAsk(p) ? "needs" : "idle";
}

/** A recap holds at most this much of the chat, newest kept, so it never swamps the order it goes with. */
export const RECAP_CHARS = 6000;
const RECAP_LINE_CHARS = 700;

/**
 * The chat so far as plain text, for an agent taking over from another one that can't hand over
 * its own memory (a Claude Code foreman switched to Codex, or the other way round).
 */
export function recapOf(messages: readonly Message[]): string {
  const lines: string[] = [];
  let size = 0;
  for (const m of [...messages].reverse()) {
    const line = recapLine(m);
    if (!line) continue;
    const cut = line.length > RECAP_LINE_CHARS ? `${line.slice(0, RECAP_LINE_CHARS)}…` : line;
    if (size + cut.length > RECAP_CHARS) break;
    lines.unshift(cut);
    size += cut.length + 2;
  }
  return lines.join("\n\n");
}

function recapLine(m: Message): string | undefined {
  if (m.kind === "order" && !m.scrapped && m.words.trim()) return `Boss: ${m.words.trim()}`;
  if (m.kind === "reply" && !m.scrapped && !m.handover && !m.compact && m.text.trim()) return `Foreman: ${m.text.trim()}`;
  if (m.kind === "handover") return `Handover note: ${m.text.trim()}`;
  return undefined;
}

export const shiftCount = (project: Project) => project.messages.filter((m) => m.kind === "reply" && !m.handover && !m.compact).length;

/**
 * The floor as saved. Unfinished replies stay unfinished: the background service may still be
 * running them, and the window follows them again (or cuts them off) once it's open.
 */
export function restore(state: FloorState): FloorState {
  const projects = state.projects
    // Unsent words last while the app is open, so switching chats keeps them; a new start begins with empty boxes.
    .map((p) => (p.draft === undefined ? p : { ...p, draft: undefined }))
    // A new project with nothing left in it holds nothing worth keeping; one with a folder or a name stays.
    .filter((p) => !p.fresh || !isBlankDraft(p));
  const selectedId = projects.some((p) => p.id === state.selectedId) ? state.selectedId : projects[0]?.id;
  return { projects, selectedId };
}

export const findReply = (project: Project | undefined, replyId: string): Reply | undefined =>
  project?.messages.find((m): m is Reply => m.kind === "reply" && m.id === replyId);

/** What a project with no folder is called until the boss names it. */
export const SCRATCH_NAME = "scratch chat";
