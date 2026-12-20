import { describe, expect, it } from "vitest";
import { freshProject } from "./floor";
import { DEFAULT_SIDE_VIEW, sideGroups } from "./sideView";
import type { Machine, Project, Reply } from "../../shared/types";

const NOW = 1_000_000;
const pi: Machine = { id: "m-pi", name: "pi", host: "pi" };

function done(at: number): Reply {
  return { kind: "reply", id: `r${at}`, who: "4120", text: "ok", tools: [], crew: [], done: true, shift: 1, title: "t", startedAt: at - 10, endedAt: at };
}

function project(id: string, name: string, over: Partial<Project> = {}): Project {
  return { ...freshProject(), id, name, renamed: true, fresh: false, root: `/dev/${name}`, messages: [done(500)], ...over };
}

const ids = (groups: ReturnType<typeof sideGroups>) => groups.map((g) => [g.label, g.items.map((p) => p.id)]);

describe("the sidebar's project list", () => {
  const a = project("a", "alpha", { messages: [done(300)] });
  const b = project("b", "bravo", { messages: [done(900)], machine: pi, root: "/home/pi/bravo" });
  const c = project("c", "charlie", { messages: [{ ...done(700), error: "boom" }] });
  const d = project("d", "alpha again", { root: "/dev/alpha", messages: [done(800)] });

  it("groups by status, newest first, the way it always has", () => {
    expect(ids(sideGroups([a, b, c, d], DEFAULT_SIDE_VIEW, [pi], NOW))).toEqual([
      ["Needs you", ["c"]],
      ["Idle", ["b", "d", "a"]],
    ]);
  });

  it("groups by machine, This PC first", () => {
    expect(ids(sideGroups([a, b, c, d], { ...DEFAULT_SIDE_VIEW, group: "machine" }, [pi], NOW))).toEqual([
      ["This PC", ["d", "c", "a"]],
      ["pi", ["b"]],
    ]);
  });

  it("groups by project folder, the folder worked in last first", () => {
    expect(ids(sideGroups([a, b, c, d], { ...DEFAULT_SIDE_VIEW, group: "project" }, [pi], NOW))).toEqual([
      ["bravo @pi", ["b"]],
      ["alpha", ["d", "a"]],
      ["charlie", ["c"]],
    ]);
  });

  it("sorts by name or by status inside a group, with no group at all", () => {
    expect(ids(sideGroups([a, b, c, d], { ...DEFAULT_SIDE_VIEW, group: "none", sort: "name" }, [pi], NOW))).toEqual([["", ["a", "d", "b", "c"]]]);
    expect(ids(sideGroups([a, b, c, d], { ...DEFAULT_SIDE_VIEW, group: "none", sort: "status" }, [pi], NOW))).toEqual([["", ["c", "b", "d", "a"]]]);
  });

  it("keeps a draft on top of the latest-activity order", () => {
    const draft = { ...freshProject(), id: "new" };
    expect(sideGroups([a, draft], { ...DEFAULT_SIDE_VIEW, group: "none" }, [], NOW)[0]?.items.map((p) => p.id)).toEqual(["new", "a"]);
  });
});
