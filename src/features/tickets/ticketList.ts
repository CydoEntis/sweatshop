import { readSave, writeSave } from "../../shared/saves";
import {
  priorityOf,
  STATUS_NAMES,
  STATUS_ORDER,
  statusTone,
  ticketId,
  type Group,
  type Row,
  type TicketSort,
} from "./tickets";

type Label = Row["labels"][number];

export type TicketType =
  | "security"
  | "crash"
  | "bug"
  | "feature"
  | "infra"
  | "docs"
  | "perf";

/** First match wins, in this order. */
const TYPE_WORDS: [TicketType, RegExp][] = [
  ["security", /\bsecurity\b/],
  ["crash", /\bcrash(es)?\b/],
  ["bug", /\bbug\b/],
  ["feature", /\b(enhancement|feature)\b/],
  ["infra", /\binfra(structure)?\b/],
  ["docs", /\bdoc(s|umentation)?\b/],
  ["perf", /\b(perf|performance)\b/],
];

/** "type:bug" and "kind/bug" read as "bug". */
export const labelText = (name: string) =>
  name.replace(/^(type|kind)\s*[:/]\s*/i, "");

const typeOfLabel = (name: string): TicketType | undefined => {
  const n = labelText(name).toLowerCase();
  return TYPE_WORDS.find(([, re]) => re.test(n))?.[0];
};

export function ticketType(labels: readonly Label[]): TicketType | undefined {
  const found = labels.map((l) => typeOfLabel(l.name));
  return TYPE_WORDS.map(([t]) => t).find((t) => found.includes(t));
}

const isPriorityLabel = (name: string) => /^priority\s*[:/]/i.test(name);
/** A label that says something other than type or priority: the only kind a row may show. */
const plain = (l: Label) => !typeOfLabel(l.name) && !isPriorityLabel(l.name);

export type Hidden = {
  labels: Set<string>;
  status: boolean;
  assignee: boolean;
  /** What the note says, in order. */
  notes: string[];
};

/** What varies between the rows now visible; what doesn't is said once, not on every row. */
export function hiddenFacets(rows: readonly Row[], mine: Set<string>): Hidden {
  const out: Hidden = { labels: new Set(), status: false, assignee: false, notes: [] };
  if (rows.length < 2) return out;
  if (rows.length > 2) {
    const [first, ...rest] = rows;
    for (const l of first?.labels.filter(plain) ?? [])
      if (rest.every((t) => t.labels.some((x) => x.name === l.name))) {
        out.labels.add(l.name);
        out.notes.push(`all tagged ${labelText(l.name)}`);
      }
  }
  const status = rows.map((t) => t.status ?? "Open");
  if (status.every((s) => s === status[0])) {
    out.status = true;
    out.notes.push(`all ${status[0]}`);
  }
  const who = rows.map((t) => t.assignees[0] ?? "");
  if (who.every((w) => w === who[0])) {
    out.assignee = true;
    out.notes.push(
      !who[0]
        ? "none assigned"
        : rows.every((t) => mine.has(ticketId(t)))
          ? "all assigned to you"
          : `all ${who[0]}`,
    );
  }
  return out;
}

/** The one extra label a row may show, and how many more it has. */
export function extraLabel(t: Row, hidden: Set<string>) {
  const rest = t.labels.filter((l) => plain(l) && !hidden.has(l.name));
  const [first] = rest;
  return first && { label: first, more: rest.length - 1 };
}

/** "1 In Progress · 2 Backlog", or "all Backlog" when they are all one. */
export function statusSummary(rows: readonly Row[]): string {
  const tones = rows.map((t) => statusTone(t.status, t.statusType));
  const counts = STATUS_ORDER.map(
    (s) => [s, tones.filter((x) => x === s).length] as const,
  ).filter(([, n]) => n);
  const [only] = counts;
  if (only && counts.length === 1) return `all ${STATUS_NAMES[only[0]]}`;
  return counts.map(([s, n]) => `${n} ${STATUS_NAMES[s]}`).join(" · ");
}

const DAY = 86_400_000;
export const STALE_DAYS = 30;
export function isStale(t: Pick<Row, "updated">, now: number): boolean {
  const at = t.updated ? Date.parse(t.updated) : NaN;
  return Number.isFinite(at) && now - at > STALE_DAYS * DAY;
}

export type NeedsYou = {
  urgent: number;
  security: number;
  stale: number;
  unassigned: number;
  /** The label that says security most often, for the Label filter. */
  securityLabel: string;
};

export function needsYou(rows: readonly Row[], now: number): NeedsYou {
  const sec = rows.filter((t) => ticketType(t.labels) === "security");
  const named = new Map<string, number>();
  for (const l of sec.flatMap((t) => t.labels))
    if (typeOfLabel(l.name) === "security")
      named.set(l.name, (named.get(l.name) ?? 0) + 1);
  const [top] = [...named].sort((a, b) => b[1] - a[1]);
  return {
    urgent: rows.filter((t) => priorityOf(t) === "urgent").length,
    security: sec.length,
    stale: rows.filter((t) => isStale(t, now)).length,
    unassigned: rows.filter((t) => t.assignees.length === 0).length,
    securityLabel: top?.[0] ?? "security",
  };
}

/** What a place remembers about its list. A group left unset follows the tracker. */
export type ListPrefs = {
  group?: Group;
  sort: TicketSort;
  up: boolean;
  /** `<grouping>:<group id>` of each folded group. */
  folded: string[];
};
export const DEFAULT_PREFS: ListPrefs = { sort: "updated", up: false, folded: [] };

/** Priority, unless the tracker has none to group by (GitHub without `priority:*` labels). */
export function defaultGroup(tracker: string | undefined, rows: readonly Row[]): Group {
  return tracker === "github" && rows.every((t) => priorityOf(t) === "none")
    ? "status"
    : "priority";
}

const PREFS_KEY = "sweatshop.ticketList.v1";
export function parsePrefs(text: string | null): Record<string, ListPrefs> {
  try {
    const found: unknown = JSON.parse(text ?? "{}");
    return found && typeof found === "object"
      ? (found as Record<string, ListPrefs>)
      : {};
  } catch {
    return {};
  }
}
export const readPrefs = () => parsePrefs(readSave(PREFS_KEY));
export const writePrefs = (all: Record<string, ListPrefs>) =>
  writeSave(PREFS_KEY, JSON.stringify(all));
