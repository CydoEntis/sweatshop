import type {
  LinearTeam,
  ListedTicket,
  PlaneProject,
  RepoView,
  TicketSource,
  TicketSpot,
} from "../../shared/api";
import { LANES, type FloorJob } from "../factory/line";

/** A ticket listed from one place in a tracker, and which place: it's read again from there. */
export type Row = ListedTicket & { source: TicketSource; spot: TicketSpot };

export const SOURCE_NAMES: Record<TicketSource, string> = {
  github: "GitHub",
  linear: "Linear",
  plane: "Plane",
  files: "Files",
};

/** A repo a ticket can go to: one with a factory, or a project folder that could get one. */
export type Place = { path: string; name: string; repo?: RepoView };

/** One folder however it was typed: Windows paths come back with either slash and any case. */
const pathKey = (path: string) =>
  path.replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();
export const samePath = (a: string, b: string) => pathKey(a) === pathKey(b);
const same = (a: string | null | undefined, b: string | null | undefined) =>
  (a ?? "").trim().toLowerCase() === (b ?? "").trim().toLowerCase();
const address = (url: string | null | undefined) =>
  (url ?? "").trim().replace(/\/+$/, "").toLowerCase();

/** Factory repos first, then the project folders that have none yet. */
export function placesFor(
  repos: readonly RepoView[],
  folders: readonly string[],
  nameOf: (path: string) => string,
): Place[] {
  const withFactory = repos
    .filter((r) => r.config)
    .map((r) => ({ path: r.settings.path, name: r.name, repo: r }));
  const known = new Set(withFactory.map((p) => pathKey(p.path)));
  return [
    ...withFactory,
    ...folders
      .filter((f) => !known.has(pathKey(f)))
      .map((path) => ({ path, name: nameOf(path) })),
  ];
}

/**
 * A spot as one string, for the sidebar's pick and the target chosen for it. A Linear project is
 * a narrowing within its team, so it's left out: the team's entry stays picked.
 */
export function spotId(spot: TicketSpot): string {
  if (spot.tracker === "github" || spot.tracker === "files")
    return `${spot.tracker}:${pathKey(spot.repo)}`;
  if (spot.tracker === "linear")
    return `linear:${(spot.team ?? "").toUpperCase()}`;
  const project = spot.project.toUpperCase();
  return `plane:${address(spot.address)}|${spot.workspace}|${project}`;
}

/** The whole spot as one string, project and all: a list loaded for it is for this and only this. */
export const loadId = (spot: TicketSpot) =>
  spot.tracker === "linear" ? `${spotId(spot)}/${spot.project ?? ""}` : spotId(spot);

/** One entry in the Tickets sidebar. */
export type SpotItem = { id: string; spot: TicketSpot; name: string; sub?: string };
/** The sidebar's entries for one tracker. `connect` is a tracker that needs its key first. */
export type SpotGroup = {
  tracker: TicketSource;
  title: string;
  items: SpotItem[];
  connect?: SpotItem;
};

/** A Plane workspace a factory names, where its projects can be listed. */
export type PlaneWorkspace = { address: string; workspace: string };

/** Whether a repo's factory reads that Plane workspace. */
const onPlane = (r: RepoView, w: PlaneWorkspace) =>
  r.config?.tracker === "plane" &&
  same(address(r.config.planeUrl), address(w.address)) &&
  r.config.workspace?.trim() === w.workspace;

/** Every Plane workspace the factories name, once each. */
export function planeWorkspaces(repos: readonly RepoView[]): PlaneWorkspace[] {
  const out: PlaneWorkspace[] = [];
  for (const r of repos) {
    const c = r.config;
    if (c?.tracker !== "plane" || !c.planeUrl || !c.workspace) continue;
    const w = {
      address: c.planeUrl.trim().replace(/\/+$/, ""),
      workspace: c.workspace.trim(),
    };
    const known = out.some(
      (o) => same(o.address, w.address) && o.workspace === w.workspace,
    );
    if (!known) out.push(w);
  }
  return out;
}

/** What the sidebar knows about the trackers beyond the repos: Linear's teams, Plane's projects. */
export type Known = {
  keys: readonly string[];
  teams?: readonly LinearTeam[];
  /** Each Plane workspace's projects, by `address|workspace`, once read. */
  plane: Readonly<Record<string, readonly PlaneProject[]>>;
};

export const workspaceId = (w: PlaneWorkspace) => `${address(w.address)}|${w.workspace}`;

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/**
 * The Tickets sidebar, tracker first: GitHub's issues by repo; Linear's whole workspace, then
 * each team (projects narrow a team on the page); Plane's projects in the workspaces factories
 * name; and the repos whose factory reads ticket files.
 */
export function spotGroups(
  places: readonly Place[],
  repos: readonly RepoView[],
  known: Known,
): SpotGroup[] {
  const github: SpotItem[] = places.map((p) => {
    const spot: TicketSpot = { tracker: "github", repo: p.path };
    return { id: spotId(spot), spot, name: p.name };
  });
  const groups: SpotGroup[] = [
    { tracker: "github", title: "GitHub", items: github },
  ];

  const all: TicketSpot = { tracker: "linear" };
  const linear: SpotGroup = { tracker: "linear", title: "Linear", items: [] };
  if (known.keys.includes("linear")) {
    linear.items.push({
      id: spotId(all),
      spot: all,
      name: "All teams",
      sub: "Every open issue",
    });
    for (const t of known.teams ?? []) {
      const spot: TicketSpot = { tracker: "linear", team: t.key };
      const sub = `${t.key} · ${plural(t.projects.length, "project")}`;
      linear.items.push({ id: spotId(spot), spot, name: t.name, sub });
    }
  } else {
    linear.connect = {
      id: spotId(all),
      spot: all,
      name: "Connect Linear",
      sub: "Add your API key",
    };
  }
  groups.push(linear);

  const plane: SpotItem[] = [];
  for (const w of planeWorkspaces(repos)) {
    const configured = repos
      .filter((r) => onPlane(r, w) && r.config?.project)
      .map((r) => (r.config?.project ?? "").trim().toUpperCase())
      .map((identifier) => ({ identifier, name: identifier }));
    // Until the workspace's own list is read, or if it can't be, the projects factories name.
    const projects = known.plane[workspaceId(w)] ?? configured;
    for (const p of projects) {
      const spot: TicketSpot = {
        tracker: "plane",
        address: w.address,
        workspace: w.workspace,
        project: p.identifier,
      };
      const sub = `${p.identifier} · ${w.workspace}`;
      if (!plane.some((i) => i.id === spotId(spot)))
        plane.push({ id: spotId(spot), spot, name: p.name, sub });
    }
  }
  if (plane.length)
    groups.push({ tracker: "plane", title: "Plane", items: plane });

  const files: SpotItem[] = repos
    .filter((r) => r.config?.tracker === "files")
    .map((r) => {
      const spot: TicketSpot = { tracker: "files", repo: r.settings.path };
      return { id: spotId(spot), spot, name: r.name, sub: ".factory/tickets/" };
    });
  if (files.length)
    groups.push({ tracker: "files", title: "Ticket files", items: files });
  return groups;
}

/**
 * The factory a spot's tickets go to unless the boss picks another: for a repo's own issues or
 * files, that repo; for Linear, the factory set to that team, else one reading every team; for
 * Plane, the factory on that project. None when no factory is linked: the boss picks.
 */
export function linkedRepo(
  spot: TicketSpot,
  repos: readonly RepoView[],
): string | undefined {
  const factories = repos.filter((r) => r.config);
  if (spot.tracker === "github" || spot.tracker === "files") return spot.repo;
  if (spot.tracker === "linear") {
    const linear = factories.filter((r) => r.config?.tracker === "linear");
    const team = spot.team && linear.find((r) => same(r.config?.project, spot.team));
    const everyTeam = linear.find((r) => !r.config?.project?.trim());
    return (team || everyTeam)?.settings.path;
  }
  return factories.find(
    (r) => onPlane(r, spot) && same(r.config?.project, spot.project),
  )?.settings.path;
}

/** Where a repo's factory reads its tickets, for opening the page on them from the floor. */
export function spotFor(repo: RepoView): TicketSpot {
  const c = repo.config;
  const path = repo.settings.path;
  // The settings' `project` is Linear's team key, or Plane's project identifier.
  const named = c?.project?.trim().toUpperCase();
  if (c?.tracker === "linear")
    return named ? { tracker: "linear", team: named } : { tracker: "linear" };
  if (c?.tracker === "plane" && c.planeUrl && c.workspace && named)
    return {
      tracker: "plane",
      address: c.planeUrl.trim().replace(/\/+$/, ""),
      workspace: c.workspace.trim(),
      project: named,
    };
  if (c?.tracker === "files") return { tracker: "files", repo: path };
  return { tracker: "github", repo: path };
}

/** The jobs a spot's tickets could already be: a repo's own for its issues and files, whose
 * numbers mean nothing elsewhere; every repo's for Linear and Plane, whose ids are the workspace's. */
export const jobsFor = (spot: TicketSpot, jobs: FloorJob[]) =>
  spot.tracker === "github" || spot.tracker === "files"
    ? jobs.filter((j) => samePath(j.repo.settings.path, spot.repo))
    : jobs;

/** Where a ticket already is on the line: still moving, waiting on you, or done with a PR. */
export type OnLine =
  | { kind: "moving"; station: string; dir: string }
  | { kind: "waiting"; dir: string }
  | { kind: "pr"; pr: number; dir: string };

const bare = (key: string) => key.replace(/^#/, "").toLowerCase();
export const ticketId = (t: { source: string; key: string }) =>
  `${t.source}:${bare(t.key)}`;

/** Every ticket that is a job on the floor, by `ticketId`. */
export function onLineIndex(jobs: FloorJob[]): Map<string, OnLine> {
  const out = new Map<string, OnLine>();
  for (const { view } of jobs) {
    const j = view.job;
    if (!j || j.outcome === "rejected" || j.outcome === "closed") continue;
    const id = ticketId(j.ticket);
    if (j.pr !== null && (j.stage === "done" || j.outcome))
      out.set(id, { kind: "pr", pr: j.pr, dir: view.dir });
    else if (j.stage === "needs-human" || j.stage === "approve")
      out.set(id, { kind: "waiting", dir: view.dir });
    else
      out.set(id, {
        kind: "moving",
        station: LANES.find((l) => l.id === j.stage)?.name ?? j.stage,
        dir: view.dir,
      });
  }
  return out;
}

export const VIEWS = [
  { id: "open", name: "All open" },
  { id: "mine", name: "Assigned to me" },
  { id: "off", name: "Not on the line" },
  { id: "urgent", name: "Urgent and high" },
] as const;
export type View = (typeof VIEWS)[number]["id"];

/** Status as one of a few colours, whatever words the tracker uses. */
export type StatusTone = "todo" | "backlog" | "progress" | "review" | "done";
export function statusTone(
  status: string | null,
  type?: string | null,
): StatusTone {
  const s = (status ?? "open").toLowerCase();
  // The tracker's own kind of state beats its wording; Linear files review under started.
  switch (type?.toLowerCase()) {
    case "backlog":
    case "triage":
      return "backlog";
    case "unstarted":
      return "todo";
    case "started":
      return /review|qa|verify/.test(s) ? "review" : "progress";
    case "completed":
    case "cancelled":
    case "canceled":
      return "done";
  }
  if (/done|closed|complete|merged|cancel/.test(s)) return "done";
  if (/review|qa|verify/.test(s)) return "review";
  if (/progress|started|doing|active/.test(s)) return "progress";
  if (/backlog|triage|icebox/.test(s)) return "backlog";
  return "todo";
}

export const PRIORITIES = ["urgent", "high", "medium", "low", "none"] as const;
export type Priority = (typeof PRIORITIES)[number];
/** Priority as one of five steps: trackers name them differently, and GitHub only by label. */
export function priorityOf(
  t: Pick<ListedTicket, "priority" | "labels">,
): Priority {
  const words = [t.priority ?? "", ...t.labels.map((l) => l.name)]
    .join(" ")
    .toLowerCase();
  if (/urgent|critical|\bp0\b/.test(words)) return "urgent";
  if (/\bhigh\b|\bp1\b/.test(words)) return "high";
  if (/medium|normal|\bp2\b/.test(words)) return "medium";
  if (/\blow\b|\bp3\b|minor/.test(words)) return "low";
  return "none";
}
export const PRIORITY_BARS: Record<Priority, number> = {
  urgent: 4,
  high: 3,
  medium: 2,
  low: 1,
  none: 0,
};

export type Filters = {
  view: View;
  search: string;
  status: string;
  label: string;
  priority: Priority | "";
};
export const NO_FILTERS: Filters = {
  view: "open",
  search: "",
  status: "",
  label: "",
  priority: "",
};

/** `mine` is the set of tickets the tracker says are assigned to the boss. */
export function keepTicket(
  t: Row,
  f: Filters,
  line: Map<string, OnLine>,
  mine: Set<string>,
): boolean {
  const id = ticketId(t);
  if (f.view === "mine" && !mine.has(id)) return false;
  if (f.view === "off" && line.has(id)) return false;
  if (f.view === "urgent" && !["urgent", "high"].includes(priorityOf(t)))
    return false;
  if (f.status && statusTone(t.status, t.statusType) !== f.status) return false;
  if (f.label && !t.labels.some((l) => l.name === f.label)) return false;
  if (f.priority && priorityOf(t) !== f.priority) return false;
  const q = f.search.trim().toLowerCase().replace(/^#/, "");
  return (
    !q ||
    [t.key, t.title, ...t.labels.map((l) => l.name)].some((s) =>
      s.toLowerCase().includes(q),
    )
  );
}

export const viewCounts = (
  rows: Row[],
  line: Map<string, OnLine>,
  mine: Set<string>,
): Record<View, number> =>
  Object.fromEntries(
    VIEWS.map((v) => [
      v.id,
      rows.filter((t) =>
        keepTicket(t, { ...NO_FILTERS, view: v.id }, line, mine),
      ).length,
    ]),
  ) as Record<View, number>;

export const TICKET_SORTS = [
  { id: "updated", name: "Updated" },
  { id: "priority", name: "Priority" },
  { id: "id", name: "Id" },
] as const;
export type TicketSort = (typeof TICKET_SORTS)[number]["id"];

const time = (s: string | null) => (s ? Date.parse(s) || 0 : 0);
const num = (key: string) => Number(key.match(/\d+/g)?.pop() ?? 0);
const SORT_VALUE: Record<TicketSort, (t: Row) => number> = {
  updated: (t) => time(t.updated),
  priority: (t) => PRIORITY_BARS[priorityOf(t)],
  id: (t) => num(t.key),
};
export function sortTickets(rows: Row[], sort: TicketSort, up: boolean): Row[] {
  const v = SORT_VALUE[sort];
  return [...rows].sort((a, b) => (up ? 1 : -1) * (v(a) - v(b)));
}

export const GROUPS = [
  { id: "none", name: "No grouping" },
  { id: "status", name: "Status" },
  { id: "priority", name: "Priority" },
  { id: "assignee", name: "Assignee" },
] as const;
export type Group = (typeof GROUPS)[number]["id"];

export const STATUS_NAMES: Record<StatusTone, string> = {
  progress: "In Progress",
  review: "In Review",
  todo: "Todo",
  backlog: "Backlog",
  done: "Done",
};
export const STATUS_ORDER: StatusTone[] = [
  "progress",
  "review",
  "todo",
  "backlog",
  "done",
];
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function byAssignee(rows: Row[]) {
  const names = [...new Set(rows.flatMap((t) => t.assignees.slice(0, 1)))].sort();
  return [...names, ""]
    .map((n) => ({
      id: `assignee:${n}`,
      name: n || "Unassigned",
      rows: rows.filter((t) => (t.assignees[0] ?? "") === n),
    }))
    .filter((g) => g.rows.length);
}

export function groupTickets(
  rows: Row[],
  group: Group,
): { id: string; name: string; rows: Row[] }[] {
  if (group === "none") return [{ id: "all", name: "", rows }];
  if (group === "assignee") return byAssignee(rows);
  const keyOf = (t: Row) =>
    group === "status" ? statusTone(t.status, t.statusType) : priorityOf(t);
  const order: readonly string[] =
    group === "status" ? STATUS_ORDER : PRIORITIES;
  const nameOf = (k: string) =>
    group === "status" ? STATUS_NAMES[k as StatusTone] : cap(k);
  return order
    .map((k) => ({
      id: k,
      name: nameOf(k),
      rows: rows.filter((t) => keyOf(t) === k),
    }))
    .filter((g) => g.rows.length);
}

/** Up to this many tickets go into the factory in one hand-in. */
export const MAX_BATCH = 20;

/** The hand-in batch, in order: adding one already in takes it out. */
export function toggleBatch(batch: Row[], t: Row): Row[] {
  const id = ticketId(t);
  if (batch.some((b) => ticketId(b) === id))
    return batch.filter((b) => ticketId(b) !== id);
  return batch.length >= MAX_BATCH ? batch : [...batch, t];
}

/** The ticket as a message for a foreman: its title, link and text, for "Work on it". */
export function workOrder(t: Row, text: string): string {
  const head = `${SOURCE_NAMES[t.source]} ${t.source === "github" ? `#${t.key}` : t.key}: ${t.title}`;
  return [head, t.url ?? "", "", text.trim()]
    .filter((l, i) => i !== 1 || l)
    .join("\n");
}
