import type { BossMessage, Employee, Foreman, ForemanMessage, Message, Project, Provider, WorkEvent } from "./types";

/** Livid and above count towards the SOS easter egg. */
const RAGE_COUNTS_FROM = 2;
/** After this many shouted orders a foreman starts tapping SOS on the desk. */
export const SOS_AFTER = 10;
const MAX_MESSAGES_KEPT = 300;
/** A crew member's work log keeps only its latest lines. */
const MAX_ACTIONS_KEPT = 200;

export type FloorState = { projects: Project[]; selectedId?: string };

export type Target = { projectId: string; replyId: string };

export type FloorAction =
  | { type: "open"; project: Project }
  | { type: "select"; projectId: string }
  | { type: "assign"; projectId: string; boss: BossMessage; replyId: string }
  | { type: "event"; target: Target; event: WorkEvent }
  | { type: "notice"; projectId: string; text: string }
  | { type: "fire"; projectId: string; replacement?: Foreman }
  | { type: "hireForeman"; projectId: string; foreman: Foreman }
  | { type: "handoverSent"; projectId: string }
  | { type: "dismiss"; target: Target; employeeId: string }
  | { type: "promote"; target: Target; employeeId: string }
  | { type: "close"; projectId: string };

let counter = 0;
export const newId = (prefix: string) =>
  `${prefix}-${Date.now().toString(36)}${(counter++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export const newBadge = () => String(1000 + Math.floor(Math.random() * 9000));

export const newForeman = (handover?: string): Foreman => ({
  badge: newBadge(),
  handover,
  handoverPending: Boolean(handover),
  ragePrompts: 0,
});

export function newProject(folder: string, provider: Provider): Project {
  return {
    id: newId("p"),
    folder,
    provider,
    foreman: newForeman(),
    fired: [],
    tokens: 0,
    costUsd: 0,
    messages: [],
  };
}

const notice = (text: string): Message => ({ kind: "notice", id: newId("n"), text });

/** Anyone still working when the foreman stops has been sent home with it. */
const sendCrewHome = (crew: Employee[]): Employee[] =>
  crew.map((e) => (e.status === "working" ? { ...e, status: "stopped" } : e));

function updateCrew(crew: Employee[], id: string, change: (e: Employee) => Employee): Employee[] {
  return crew.map((e) => (e.id === id ? change(e) : e));
}

export function applyEvent(reply: ForemanMessage, event: WorkEvent): ForemanMessage {
  switch (event.type) {
    case "text":
      return { ...reply, text: reply.text + event.text };
    case "paragraph":
      return reply.text && !reply.text.endsWith("\n") ? { ...reply, text: reply.text + "\n\n" } : reply;
    case "tool":
      return { ...reply, tools: [...reply.tools, { name: event.name, detail: event.detail }] };
    case "hire":
      if (reply.crew.some((e) => e.id === event.id)) return reply;
      return {
        ...reply,
        crew: [...reply.crew, { id: event.id, badge: newBadge(), task: event.task || "Helping out", status: "working", actions: [] }],
      };
    case "crewAction":
      return {
        ...reply,
        crew: updateCrew(reply.crew, event.id, (e) => ({ ...e, actions: [...e.actions, event.detail].slice(-MAX_ACTIONS_KEPT) })),
      };
    case "crewDone":
      return {
        ...reply,
        crew: updateCrew(reply.crew, event.id, (e) => ({ ...e, status: event.outcome, summary: event.summary ?? e.summary })),
      };
    case "error":
      return { ...reply, error: reply.error ? `${reply.error}\n${event.message}` : event.message };
    case "cancelled":
      return { ...reply, done: true, interrupted: true, crew: sendCrewHome(reply.crew) };
    case "done":
      return { ...reply, done: true, crew: sendCrewHome(reply.crew) };
    case "session":
    case "usage":
      return reply;
  }
}

function mapProject(state: FloorState, id: string, change: (p: Project) => Project): FloorState {
  return { ...state, projects: state.projects.map((p) => (p.id === id ? change(p) : p)) };
}

function mapReply(project: Project, replyId: string, change: (m: ForemanMessage) => ForemanMessage): Project {
  return {
    ...project,
    messages: project.messages.map((m) => (m.kind === "foreman" && m.id === replyId ? change(m) : m)),
  };
}

const keepRecent = (messages: Message[]) => messages.slice(-MAX_MESSAGES_KEPT);

const withNotice = (project: Project, text: string): Project => ({
  ...project,
  messages: keepRecent([...project.messages, notice(text)]),
});

export function floorReducer(state: FloorState, action: FloorAction): FloorState {
  switch (action.type) {
    case "open":
      return { projects: [...state.projects, action.project], selectedId: action.project.id };
    case "select":
      return { ...state, selectedId: action.projectId };
    case "assign":
      return mapProject(state, action.projectId, (p) => {
        if (!p.foreman) return p;
        const reply: ForemanMessage = {
          kind: "foreman",
          id: action.replyId,
          foremanBadge: p.foreman.badge,
          text: "",
          tools: [],
          crew: [],
          done: false,
        };
        const shouted = action.boss.level >= RAGE_COUNTS_FROM ? 1 : 0;
        return {
          ...p,
          foreman: { ...p.foreman, ragePrompts: p.foreman.ragePrompts + shouted },
          messages: keepRecent([...p.messages, action.boss, reply]),
        };
      });
    case "event":
      return mapProject(state, action.target.projectId, (p) => {
        const { event } = action;
        const reply = p.messages.find((m): m is ForemanMessage => m.kind === "foreman" && m.id === action.target.replyId);
        // A session belongs to the foreman who gave this reply, not to a replacement hired since.
        const ownsSession = event.type === "session" && p.foreman && reply?.foremanBadge === p.foreman.badge;
        return {
          ...mapReply(p, action.target.replyId, (m) => applyEvent(m, event)),
          foreman: ownsSession && p.foreman ? { ...p.foreman, sessionId: event.id } : p.foreman,
          tokens: event.type === "usage" ? p.tokens + event.tokens : p.tokens,
          costUsd: event.type === "usage" && event.costUsd != null ? p.costUsd + event.costUsd : p.costUsd,
        };
      });
    case "notice":
      return mapProject(state, action.projectId, (p) => withNotice(p, action.text));
    case "fire":
      return mapProject(state, action.projectId, (p) => {
        if (!p.foreman) return p;
        const gone = p.foreman.badge;
        const fired: Project = { ...p, foreman: action.replacement, fired: [...p.fired, gone] };
        const slip = withNotice(fired, `PINK SLIP: Foreman ${gone} has been let go.`);
        if (!action.replacement) return slip;
        const note = action.replacement.handover ? " Handover note received." : "";
        return withNotice(slip, `Foreman ${action.replacement.badge} takes over.${note}`);
      });
    case "hireForeman":
      return mapProject(state, action.projectId, (p) =>
        p.foreman ? p : withNotice({ ...p, foreman: action.foreman }, `Foreman ${action.foreman.badge} clocks in.`),
      );
    case "handoverSent":
      return mapProject(state, action.projectId, (p) =>
        p.foreman ? { ...p, foreman: { ...p.foreman, handoverPending: false } } : p,
      );
    case "dismiss":
      return mapProject(state, action.target.projectId, (p) =>
        mapReply(p, action.target.replyId, (m) => ({
          ...m,
          crew: updateCrew(m.crew, action.employeeId, (e) => (e.status === "working" ? e : { ...e, dismissed: true })),
        })),
      );
    case "promote":
      return mapProject(state, action.target.projectId, (p) =>
        mapReply(p, action.target.replyId, (m) => ({
          ...m,
          // One employee of the month per crew.
          crew: m.crew.map((e) => ({ ...e, promoted: e.id === action.employeeId ? !e.promoted : false })),
        })),
      );
    case "close": {
      const projects = state.projects.filter((p) => p.id !== action.projectId);
      const selectedId = state.selectedId === action.projectId ? projects[0]?.id : state.selectedId;
      return { projects, selectedId };
    }
  }
}

/** The order the foreman is working on, if any. */
export const runningReply = (project: Project): ForemanMessage | undefined =>
  project.messages.find((m): m is ForemanMessage => m.kind === "foreman" && !m.done);

export const isWorking = (project: Project) => runningReply(project) !== undefined;

/** The latest order that hired anyone: the crew the panel shows. */
export function latestCrew(project: Project): ForemanMessage | undefined {
  for (let i = project.messages.length - 1; i >= 0; i--) {
    const m = project.messages[i];
    if (m?.kind === "foreman" && m.crew.length > 0) return m;
  }
  return undefined;
}

export const crewWorking = (project: Project) => runningReply(project)?.crew.filter((e) => e.status === "working").length ?? 0;

export const showsSos = (project: Project) => (project.foreman?.ragePrompts ?? 0) >= SOS_AFTER;

export function totals(projects: Project[]) {
  return projects.reduce(
    (sum, p) => ({ tokens: sum.tokens + p.tokens, costUsd: sum.costUsd + p.costUsd }),
    { tokens: 0, costUsd: 0 },
  );
}

/** After a restart nothing is running any more, so unfinished replies are marked cut off. */
export function restore(state: FloorState): FloorState {
  return {
    ...state,
    projects: state.projects.map((p) => ({
      ...p,
      messages: p.messages.map((m) => (m.kind === "foreman" && !m.done ? applyEvent(m, { type: "cancelled" }) : m)),
    })),
  };
}
