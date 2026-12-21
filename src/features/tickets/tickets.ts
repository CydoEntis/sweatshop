import type { ListedTicket, RepoView, TicketSource } from "../../shared/api";
import { LANES, type FloorJob } from "../factory/line";

/** A ticket listed from one tracker, and which tracker. */
export type Row = ListedTicket & { source: TicketSource };

export const SOURCE_NAMES: Record<TicketSource, string> = {
  github: "GitHub",
  linear: "Linear",
  plane: "Plane",
  files: "Files",
};

const SOURCES = Object.keys(SOURCE_NAMES) as TicketSource[];

/** A repo the Tickets page lists: one with a factory, or a project folder that could get one. */
export type Place = { path: string; name: string; repo?: RepoView };

/** One folder however it was typed: Windows paths come back with either slash and any case. */
const pathKey = (path: string) =>
  path.replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();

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

/** The tracker a repo's factory reads, when it has a factory and the tracker is one Sweatshop lists. */
export const factoryTracker = (place: Place): TicketSource | undefined =>
  SOURCES.find((s) => s === place.repo?.config?.tracker);

/**
 * Where a repo's tickets can be read from, no factory needed: its factory's tracker first when it
 * has one, then GitHub issues, then Linear once a key is saved. Plane needs a factory's address and
 * project, so it's only there as a factory's own tracker.
 */
export function sourcesFor(
  place: Place | undefined,
  keys: readonly string[],
): TicketSource[] {
  if (!place) return [];
  const own = factoryTracker(place);
  const all: TicketSource[] = own ? [own] : [];
  if (own !== "github") all.push("github");
  if (own !== "linear" && keys.includes("linear")) all.push("linear");
  return all;
}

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
export function statusTone(status: string | null): StatusTone {
  const s = (status ?? "open").toLowerCase();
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
  if (f.status && statusTone(t.status) !== f.status) return false;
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
] as const;
export type Group = (typeof GROUPS)[number]["id"];

const STATUS_NAMES: Record<StatusTone, string> = {
  progress: "In progress",
  review: "In review",
  todo: "Todo",
  backlog: "Backlog",
  done: "Done",
};
const STATUS_ORDER: StatusTone[] = [
  "progress",
  "review",
  "todo",
  "backlog",
  "done",
];
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function groupTickets(
  rows: Row[],
  group: Group,
): { id: string; name: string; rows: Row[] }[] {
  if (group === "none") return [{ id: "all", name: "", rows }];
  const keyOf = (t: Row) =>
    group === "status" ? statusTone(t.status) : priorityOf(t);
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
