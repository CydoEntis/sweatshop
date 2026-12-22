import { describe, expect, it } from "vitest";
import type { JobView, RepoView } from "../../shared/api";
import type { FloorJob } from "../factory/line";
import {
  groupTickets,
  jobsFor,
  keepTicket,
  linkedRepo,
  loadId,
  NO_FILTERS,
  onLineIndex,
  placesFor,
  priorityOf,
  sortTickets,
  spotFor,
  spotGroups,
  spotId,
  statusTone,
  toggleBatch,
  viewCounts,
  workOrder,
  type Row,
} from "./tickets";

const row = (key: string, more: Partial<Row> = {}): Row => ({
  source: "linear",
  spot: { tracker: "linear" },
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

  const factory = (path: string, config: object) =>
    ({
      settings: { path },
      name: path.slice(1),
      config: { tracker: "github", project: null, ...config },
    }) as unknown as RepoView;
  const eng = factory("/eng", { tracker: "linear", project: "eng" });
  const anyTeam = factory("/any", { tracker: "linear", project: null });
  const plane = factory("/game", {
    tracker: "plane",
    planeUrl: "https://plane.acme.dev/",
    workspace: "acme",
    project: "game",
  });

  it("list by tracker: GitHub by repo, Linear by team, Plane by project", () => {
    const places = placesFor([eng, plane], ["/c"], (p) => p.slice(1));
    const known = {
      keys: ["linear"],
      teams: [
        { key: "ENG", name: "Engineering", projects: [{ id: "p1", name: "API" }] },
        { key: "OPS", name: "Ops", projects: [] },
      ],
      plane: {},
    };
    const groups = spotGroups(places, [eng, plane], known);
    expect(groups.map((g) => g.tracker)).toEqual(["github", "linear", "plane"]);
    expect(groups[0]?.items.map((i) => i.name)).toEqual(["eng", "game", "c"]);
    expect(groups[1]?.items.map((i) => [i.name, i.sub])).toEqual([
      ["All teams", "Every open issue"],
      ["Engineering", "ENG · 1 project"],
      ["Ops", "OPS · 0 projects"],
    ]);
    // Until Plane's own list is read, the project the factory names.
    expect(groups[2]?.items.map((i) => i.spot)).toEqual([
      { tracker: "plane", address: "https://plane.acme.dev", workspace: "acme", project: "GAME" },
    ]);
    const read = spotGroups(places, [plane], {
      keys: [],
      plane: { "https://plane.acme.dev|acme": [{ identifier: "WEB", name: "Website" }] },
    });
    expect(read.find((g) => g.tracker === "plane")?.items.map((i) => i.name)).toEqual(["Website"]);
  });

  it("offer to connect Linear until its key is saved", () => {
    const groups = spotGroups([], [], { keys: [], plane: {} });
    const linear = groups.find((g) => g.tracker === "linear");
    expect(linear?.items).toEqual([]);
    expect(linear?.connect?.spot).toEqual({ tracker: "linear" });
    expect(groups.some((g) => g.tracker === "plane")).toBe(false);
  });

  it("send a spot's tickets to the factory linked to it, if one is", () => {
    const repos = [eng, anyTeam, plane];
    expect(linkedRepo({ tracker: "linear", team: "ENG" }, repos)).toBe("/eng");
    expect(linkedRepo({ tracker: "linear", team: "OPS" }, repos)).toBe("/any");
    expect(linkedRepo({ tracker: "linear", team: "OPS" }, [eng])).toBeUndefined();
    expect(linkedRepo({ tracker: "linear" }, [eng])).toBeUndefined();
    expect(
      linkedRepo({ tracker: "plane", address: "https://plane.acme.dev", workspace: "acme", project: "GAME" }, repos),
    ).toBe("/game");
    expect(linkedRepo({ tracker: "github", repo: "/c" }, repos)).toBe("/c");
  });

  it("open on where a factory reads its tickets", () => {
    expect(spotFor(eng)).toEqual({ tracker: "linear", team: "ENG" });
    expect(spotFor(anyTeam)).toEqual({ tracker: "linear" });
    expect(spotFor(plane)).toEqual({
      tracker: "plane",
      address: "https://plane.acme.dev",
      workspace: "acme",
      project: "GAME",
    });
    expect(spotFor(factory("/r", {}))).toEqual({ tracker: "github", repo: "/r" });
  });

  it("tell spots apart, a Linear project only for what's loaded", () => {
    expect(spotId({ tracker: "github", repo: "C:\\Code\\App\\" })).toBe("github:c:/code/app");
    expect(spotId({ tracker: "linear", team: "eng", project: "p1" })).toBe("linear:ENG");
    expect(loadId({ tracker: "linear", team: "eng", project: "p1" })).toBe("linear:ENG/p1");
  });

  it("look for a GitHub issue on the line only in its own repo", () => {
    const at = (path: string, source: string, key: string) => ({
      ...job(source, key, { stage: "build" }),
      repo: { settings: { path } } as RepoView,
    });
    const jobs = [at("/a", "github", "9"), at("/b", "github", "9"), at("/b", "linear", "ENG-1")];
    expect(jobsFor({ tracker: "github", repo: "/a" }, jobs)).toHaveLength(1);
    expect(jobsFor({ tracker: "linear" }, jobs)).toHaveLength(3);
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
      station: "Build",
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
      ["In Progress", 1],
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
