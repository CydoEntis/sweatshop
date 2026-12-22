import { describe, expect, it } from "vitest";
import {
  defaultGroup,
  extraLabel,
  hiddenFacets,
  isStale,
  needsYou,
  parsePrefs,
  statusSummary,
  ticketType,
} from "./ticketList";
import { groupTickets, statusTone, ticketId, type Row } from "./tickets";

const lab = (...names: string[]) => names.map((name) => ({ name, color: null }));
const row = (key: string, more: Partial<Row> = {}): Row => ({
  source: "linear",
  spot: { tracker: "linear" },
  key,
  title: key,
  status: "Backlog",
  priority: null,
  labels: [],
  assignees: [],
  author: null,
  comments: null,
  updated: null,
  url: null,
  ...more,
});
const NOW = Date.parse("2026-06-01T00:00:00Z");
const daysAgo = (n: number) => new Date(NOW - n * 86_400_000).toISOString();

describe("ticket type", () => {
  it("takes the first match in the fixed order, not the label order", () => {
    expect(ticketType(lab("bug", "security"))).toBe("security");
    expect(ticketType(lab("crash", "bug"))).toBe("crash");
  });
  it("reads prefixed and alternative names", () => {
    expect(ticketType(lab("type:bug"))).toBe("bug");
    expect(ticketType(lab("enhancement"))).toBe("feature");
    expect(ticketType(lab("Documentation"))).toBe("docs");
    expect(ticketType(lab("performance"))).toBe("perf");
    expect(ticketType(lab("infra"))).toBe("infra");
  });
  it("is none for other labels", () => {
    expect(ticketType(lab("payments", "debugging"))).toBeUndefined();
  });
});

describe("status by kind", () => {
  it("maps a state's type, not its name", () => {
    expect(statusTone("Shipping", "started")).toBe("progress");
    expect(statusTone("Triage", "unstarted")).toBe("todo");
    expect(statusTone("Won't fix", "canceled")).toBe("done");
    expect(statusTone("Anything", "backlog")).toBe("backlog");
    expect(statusTone("In Review", "started")).toBe("review");
  });
  it("falls back to the name with no type", () => {
    expect(statusTone("In Progress")).toBe("progress");
  });
});

describe("hiding what is the same on every row", () => {
  const rows = [
    row("A-1", { labels: lab("repo:db", "bug"), assignees: ["Y"] }),
    row("A-2", { labels: lab("repo:db"), assignees: ["Y"] }),
    row("A-3", { labels: lab("repo:db", "ui"), assignees: ["Y"] }),
  ];
  it("hides a shared label, status and assignee and says so", () => {
    const h = hiddenFacets(rows, new Set());
    expect([...h.labels]).toEqual(["repo:db"]);
    expect(h.status).toBe(true);
    expect(h.assignee).toBe(true);
    expect(h.notes).toEqual(["all tagged repo:db", "all Backlog", "all Y"]);
  });
  it("says you when they are all mine, and none when nobody", () => {
    const mine = new Set(rows.map(ticketId));
    expect(hiddenFacets(rows, mine).notes).toContain("all assigned to you");
    const none = rows.map((t) => ({ ...t, assignees: [] }));
    expect(hiddenFacets(none, new Set()).notes).toContain("none assigned");
  });
  it("needs more than two rows for a label, and brings values back when they differ", () => {
    expect(hiddenFacets(rows.slice(0, 2), new Set()).labels.size).toBe(0);
    const mixed = [...rows, row("A-4", { status: "Todo", assignees: ["Z"] })];
    const h = hiddenFacets(mixed, new Set());
    expect(h.status).toBe(false);
    expect(h.assignee).toBe(false);
    expect(h.labels.size).toBe(0);
  });
  it("hides nothing with one row", () => {
    expect(hiddenFacets(rows.slice(0, 1), new Set()).notes).toEqual([]);
  });
});

describe("the extra label", () => {
  it("is never the type, a priority label or a hidden one, with the count of others", () => {
    const t = row("A-1", { labels: lab("type:bug", "priority:high", "repo:db", "ui", "api") });
    expect(extraLabel(t, new Set(["repo:db"]))).toEqual({
      label: { name: "ui", color: null },
      more: 1,
    });
    expect(extraLabel(row("A-2", { labels: lab("bug") }), new Set())).toBeUndefined();
  });
});

describe("group summary", () => {
  it("counts statuses in workflow order", () => {
    const rows = [row("1", { status: "Backlog" }), row("2", { status: "Doing", statusType: "started" }), row("3")];
    expect(statusSummary(rows)).toBe("1 In Progress · 2 Backlog");
  });
  it("says all when they are one", () => {
    expect(statusSummary([row("1"), row("2")])).toBe("all Backlog");
  });
});

describe("needs you", () => {
  it("counts the visible rows", () => {
    const rows = [
      row("1", { priority: "Urgent", labels: lab("security"), updated: daysAgo(40), assignees: ["Y"] }),
      row("2", { updated: daysAgo(3), labels: lab("type:security") }),
      row("3", { updated: null, assignees: ["Y"] }),
    ];
    expect(needsYou(rows, NOW)).toEqual({
      urgent: 1,
      security: 2,
      stale: 1,
      unassigned: 1,
      securityLabel: "security",
    });
  });
  it("counts a ticket as stale only after 30 days", () => {
    expect(isStale({ updated: daysAgo(31) }, NOW)).toBe(true);
    expect(isStale({ updated: daysAgo(30) }, NOW)).toBe(false);
    expect(isStale({ updated: null }, NOW)).toBe(false);
  });
});

describe("grouping and defaults", () => {
  it("groups by assignee with unassigned last", () => {
    const g = groupTickets([row("1"), row("2", { assignees: ["Bo"] })], "assignee");
    expect(g.map((x) => x.name)).toEqual(["Bo", "Unassigned"]);
  });
  it("defaults GitHub with no priority to status, everything else to priority", () => {
    expect(defaultGroup("github", [row("1")])).toBe("status");
    expect(defaultGroup("github", [row("1", { labels: lab("priority:high") })])).toBe("priority");
    expect(defaultGroup("linear", [row("1")])).toBe("priority");
  });
  it("reads saved prefs and survives junk", () => {
    expect(parsePrefs("not json")).toEqual({});
    expect(parsePrefs('{"a":{"sort":"id","up":true,"folded":[]}}').a?.sort).toBe("id");
  });
});
