import { describe, expect, it } from "vitest";
import type { JobView, RepoView } from "../../shared/api";
import type { FloorJob } from "../factory/line";
import {
  groupTickets,
  keepTicket,
  NO_FILTERS,
  onLineIndex,
  placesFor,
  priorityOf,
  sortTickets,
  sourcesFor,
  statusTone,
  toggleBatch,
  viewCounts,
  workOrder,
  type Row,
} from "./tickets";

const row = (key: string, more: Partial<Row> = {}): Row => ({
  source: "linear",
  key,
  title: `Ticket ${key}`,
  status: "Todo",
  priority: null,
  labels: [],
  assignees: [],
  author: null,
  comments: null,
  updated: null,
  url: null,
  ...more,
});
const repo = (path: string, tracker: string | null) =>
  ({
    settings: { path },
    name: path,
    config: tracker && { tracker },
  }) as unknown as RepoView;
const job = (source: string, key: string, more: object): FloorJob => ({
  view: {
    dir: `/jobs/${key}`,
    job: { ticket: { source, key }, pr: null, outcome: null, ...more },
  } as unknown as JobView,
  repo: {} as RepoView,
});

describe("tickets", () => {
  it("list factory repos first, then project folders with no factory", () => {
    const places = placesFor(
      [repo("/a", "linear"), repo("/b", null)],
      ["/A/", "/c"],
      (p) => p.slice(1),
    );
    expect(places.map((p) => [p.path, Boolean(p.repo)])).toEqual([
      ["/a", true],
      ["/c", false],
    ]);
  });

  it("read GitHub without a factory, and a factory's own tracker first", () => {
    expect(sourcesFor({ path: "/c", name: "c" }, [])).toEqual(["github"]);
    expect(sourcesFor({ path: "/c", name: "c" }, ["linear", "plane"])).toEqual([
      "github",
      "linear",
    ]);
    expect(
      sourcesFor({ path: "/a", name: "a", repo: repo("/a", "plane") }, [
        "linear",
      ]),
    ).toEqual(["plane", "github", "linear"]);
    expect(
      sourcesFor({ path: "/a", name: "a", repo: repo("/a", "linear") }, [
        "linear",
      ]),
    ).toEqual(["linear", "github"]);
    expect(sourcesFor(undefined, [])).toEqual([]);
  });

  it("know where they are on the line", () => {
    const line = onLineIndex([
      job("github", "93", { stage: "done", pr: 7, outcome: "ready" }),
      job("linear", "ENG-1", { stage: "build" }),
      job("linear", "ENG-2", { stage: "needs-human" }),
      job("linear", "ENG-3", { stage: "intake", outcome: "rejected" }),
    ]);
    expect(line.get("github:93")).toEqual({
      kind: "pr",
      pr: 7,
      dir: "/jobs/93",
    });
    expect(line.get("linear:eng-1")).toMatchObject({
      kind: "moving",
      station: "Assembly",
    });
    expect(line.get("linear:eng-2")?.kind).toBe("waiting");
    expect(line.has("linear:eng-3")).toBe(false);
  });

  it("read status and priority from whatever words the tracker uses", () => {
    expect(statusTone("In Progress")).toBe("progress");
    expect(statusTone("In Review")).toBe("review");
    expect(statusTone("Closed")).toBe("done");
    expect(statusTone(null)).toBe("todo");
    expect(priorityOf({ priority: "Urgent", labels: [] })).toBe("urgent");
    expect(
      priorityOf({ priority: null, labels: [{ name: "P1", color: null }] }),
    ).toBe("high");
    expect(priorityOf({ priority: null, labels: [] })).toBe("none");
  });

  const rows = [
    row("ENG-1", {
      priority: "High",
      updated: "2026-12-02T00:00:00Z",
      labels: [{ name: "bug", color: null }],
    }),
    row("ENG-2", { status: "In Progress", updated: "2026-12-03T00:00:00Z" }),
    row("ENG-3", { priority: "Low" }),
  ];
  const line = onLineIndex([job("linear", "ENG-2", { stage: "spec" })]);
  const mine = new Set(["linear:eng-3"]);

  it("filter by view, search, label and priority, and count each view", () => {
    const keys = (f: Partial<typeof NO_FILTERS>) =>
      rows
        .filter((t) => keepTicket(t, { ...NO_FILTERS, ...f }, line, mine))
        .map((t) => t.key);
    expect(keys({ view: "off" })).toEqual(["ENG-1", "ENG-3"]);
    expect(keys({ view: "mine" })).toEqual(["ENG-3"]);
    expect(keys({ view: "urgent" })).toEqual(["ENG-1"]);
    expect(keys({ search: "bug" })).toEqual(["ENG-1"]);
    expect(keys({ status: "progress" })).toEqual(["ENG-2"]);
    expect(keys({ priority: "low" })).toEqual(["ENG-3"]);
    expect(viewCounts(rows, line, mine)).toEqual({
      open: 3,
      mine: 1,
      off: 2,
      urgent: 1,
    });
  });

  it("sort and group", () => {
    expect(sortTickets(rows, "updated", false).map((t) => t.key)).toEqual([
      "ENG-2",
      "ENG-1",
      "ENG-3",
    ]);
    expect(sortTickets(rows, "priority", false)[0]?.key).toBe("ENG-1");
    expect(sortTickets(rows, "id", true).map((t) => t.key)).toEqual([
      "ENG-1",
      "ENG-2",
      "ENG-3",
    ]);
    expect(
      groupTickets(rows, "status").map((g) => [g.name, g.rows.length]),
    ).toEqual([
      ["In progress", 1],
      ["Todo", 2],
    ]);
  });

  it("batch in order, a second click taking one out", () => {
    const [a, b] = [row("ENG-1"), row("ENG-2")];
    expect(toggleBatch(toggleBatch([], a), b).map((t) => t.key)).toEqual([
      "ENG-1",
      "ENG-2",
    ]);
    expect(toggleBatch([a, b], row("eng-1")).map((t) => t.key)).toEqual([
      "ENG-2",
    ]);
  });

  it("become an order for a foreman", () => {
    expect(
      workOrder(row("ENG-1", { url: "https://linear.app/x" }), "Body\n"),
    ).toBe("Linear ENG-1: Ticket ENG-1\nhttps://linear.app/x\n\nBody");
    expect(workOrder(row("93", { source: "github" }), "Body")).toBe(
      "GitHub #93: Ticket 93\n\nBody",
    );
  });
});
