import { sessionTitle, sideBucket, type SideBucket } from "./floor";
import { folderName } from "../../shared/format";
import type { Machine, Project } from "../../shared/types";

/** How the project list is grouped, sorted, and what its cards show. */
export type SideView = {
  group: "status" | "project" | "machine" | "none";
  sort: "recent" | "name" | "status";
  /** Every card says which machine it's on, This PC included; otherwise only other machines say. */
  showMachine: boolean;
};

export const DEFAULT_SIDE_VIEW: SideView = { group: "status", sort: "recent", showMachine: false };

export const GROUP_BYS: { id: SideView["group"]; name: string }[] = [
  { id: "status", name: "Status" },
  { id: "project", name: "Project" },
  { id: "machine", name: "Machine" },
  { id: "none", name: "No grouping" },
];

export const SORT_BYS: { id: SideView["sort"]; name: string }[] = [
  { id: "recent", name: "Latest activity" },
  { id: "name", name: "Name" },
  { id: "status", name: "Status" },
];

/** One heading in the list and the projects under it. A group with no label shows no heading. */
type SideGroup = { id: string; label: string; items: Project[] };

const STATUS_GROUPS: { id: SideBucket; label: string }[] = [
  { id: "needs", label: "Needs you" },
  { id: "working", label: "Working" },
  { id: "idle", label: "Idle" },
];
const STATUS_ORDER: Record<SideBucket, number> = { needs: 0, working: 1, idle: 2 };
export const THIS_PC = "here";

export const machineOf = (p: Project) => p.machine?.id ?? THIS_PC;

/** When a project last did anything: its newest reply's start or end. A draft counts as now, so it sits on top. */
function lastActive(p: Project, now: number): number {
  if (p.fresh) return now;
  let at = 0;
  for (const m of p.messages) if (m.kind === "reply") at = Math.max(at, m.endedAt ?? 0, m.startedAt ?? 0);
  return at;
}

function sortProjects(items: Project[], sort: SideView["sort"], now: number): Project[] {
  const byRecent = (a: Project, b: Project) => lastActive(b, now) - lastActive(a, now);
  const byName = (a: Project, b: Project) => sessionTitle(a).localeCompare(sessionTitle(b), undefined, { sensitivity: "base", numeric: true });
  const byStatus = (a: Project, b: Project) => STATUS_ORDER[sideBucket(a)] - STATUS_ORDER[sideBucket(b)];
  const order = sort === "name" ? [byName, byRecent] : sort === "status" ? [byStatus, byRecent] : [byRecent, byName];
  return [...items].sort((a, b) => {
    for (const cmp of order) {
      const d = cmp(a, b);
      if (d) return d;
    }
    return 0;
  });
}

/** The folder a project works in, on its machine; projects with none share one group each way. */
function projectKey(p: Project): { id: string; label: string } {
  if (p.noProject) return { id: "none", label: "No project" };
  if (!p.root) return { id: "unset", label: "No folder yet" };
  const name = folderName(p.root) || p.root;
  return { id: `${machineOf(p)}|${p.root}`, label: p.machine ? `${name} @${p.machine.name}` : name };
}

function machineKey(p: Project, machines: readonly Machine[]): { id: string; label: string } {
  const id = machineOf(p);
  return { id, label: p.machine?.name ?? machines.find((m) => m.id === id)?.name ?? "This PC" };
}

/** The project list as the sidebar shows it: grouped, each group sorted, empty groups left out. */
export function sideGroups(projects: Project[], view: SideView, machines: Machine[], now: number): SideGroup[] {
  if (view.group === "none") return projects.length ? [{ id: "all", label: "", items: sortProjects(projects, view.sort, now) }] : [];
  if (view.group === "status") {
    return STATUS_GROUPS.map((g) => ({ id: g.id, label: g.label, items: sortProjects(projects.filter((p) => sideBucket(p) === g.id), view.sort, now) })).filter((g) => g.items.length);
  }
  const groups = new Map<string, SideGroup>();
  for (const p of projects) {
    const key = view.group === "machine" ? machineKey(p, machines) : projectKey(p);
    const g = groups.get(key.id) ?? { ...key, items: [] };
    g.items.push(p);
    groups.set(key.id, g);
  }
  const sorted = [...groups.values()].map((g) => ({ ...g, items: sortProjects(g.items, view.sort, now) }));
  if (view.group === "machine") {
    // This PC first, then the other machines by name.
    return sorted.sort((a, b) => Number(b.id === THIS_PC) - Number(a.id === THIS_PC) || a.label.localeCompare(b.label));
  }
  // Projects: the one worked in most recently first.
  const newest = (g: SideGroup) => Math.max(...g.items.map((p) => lastActive(p, now)));
  return sorted.sort((a, b) => newest(b) - newest(a) || a.label.localeCompare(b.label));
}
