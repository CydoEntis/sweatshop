import { beforeEach, describe, expect, it, vi } from "vitest";

const disk = vi.hoisted(() => ({ files: new Map<string, string>(), fail: false }));
vi.mock("./saves", () => ({
  readSave: (name: string) => disk.files.get(name) ?? null,
  writeSave: (name: string, text: string, onFail?: (e: unknown) => void) => {
    if (disk.fail) onFail?.(new Error("disk on fire"));
    else disk.files.set(name, text);
  },
}));
vi.mock("./problems", () => ({ logLine: vi.fn(), reportError: vi.fn() }));

import { loadFloor, saveFloor } from "./storage";
import { freshProject, type FloorState } from "../features/projects/floor";
import { sys } from "../features/projects/floor";

const FLOOR = "sweatshop.floor.v3";
const project = (id: string, texts: string[] = []) => ({ ...freshProject(), id, fresh: false, messages: texts.map((t) => sys(t)) });
const names = () => [...disk.files.keys()].sort();

beforeEach(() => {
  disk.files.clear();
  disk.fail = false;
  // the module remembers what it last wrote; a closing save resets nothing, so start each test from a whole one
  saveFloor({ projects: [] }, true);
  disk.files.clear();
});

describe("saving the floor", () => {
  it("reads a floor saved before project files existed", () => {
    const old: FloorState = { projects: [project("p-a", ["hi"])], selectedId: "p-a" };
    disk.files.set(FLOOR, JSON.stringify(old));
    expect(loadFloor()).toEqual(old);
  });

  it("writes the whole floor first, then only the projects that changed", () => {
    const a = project("p-a", ["one"]);
    const b = project("p-b", ["two"]);
    saveFloor({ projects: [a, b], selectedId: "p-a" });
    expect(names()).toEqual([FLOOR]);
    const whole = disk.files.get(FLOOR);
    const a2 = { ...a, messages: [...a.messages, sys("three")] };
    saveFloor({ projects: [a2, b], selectedId: "p-a" });
    expect(names()).toEqual([FLOOR, `${FLOOR}.p.p-a`]);
    expect(disk.files.get(FLOOR)).toBe(whole);
    saveFloor({ projects: [a2, b], selectedId: "p-a" });
    expect(names()).toHaveLength(2);
  });

  it("loads the newer project save over the whole floor's", () => {
    const a = project("p-a", ["one"]);
    const b = project("p-b", ["two"]);
    saveFloor({ projects: [a, b], selectedId: "p-a" });
    const a2 = { ...a, messages: [...a.messages, sys("three")] };
    saveFloor({ projects: [a2, b], selectedId: "p-a" });
    const back = loadFloor();
    expect(back.projects[0]?.messages).toHaveLength(2);
    expect(back.projects[1]).toEqual(b);
    expect(back.selectedId).toBe("p-a");
    expect(back).not.toHaveProperty("saveToken");
  });

  it("writes the whole floor when a project is added, removed or the open one changes", () => {
    const a = project("p-a");
    const b = project("p-b");
    saveFloor({ projects: [a], selectedId: "p-a" });
    const first = disk.files.get(FLOOR);
    saveFloor({ projects: [a, b], selectedId: "p-a" });
    const second = disk.files.get(FLOOR);
    expect(second).not.toBe(first);
    saveFloor({ projects: [a, b], selectedId: "p-b" });
    expect(JSON.parse(disk.files.get(FLOOR) ?? "").selectedId).toBe("p-b");
    saveFloor({ projects: [b], selectedId: "p-b" });
    expect(JSON.parse(disk.files.get(FLOOR) ?? "").projects).toHaveLength(1);
  });

  it("never reads a project save from before the last whole save", () => {
    const a = project("p-a", ["one"]);
    saveFloor({ projects: [a], selectedId: "p-a" });
    saveFloor({ projects: [{ ...a, messages: [sys("old")] }], selectedId: "p-a" });
    const stale = disk.files.get(`${FLOOR}.p.p-a`);
    const fresh = { ...a, messages: [sys("one"), sys("newest")] };
    saveFloor({ projects: [fresh], selectedId: "p-a" }, true);
    expect(disk.files.get(`${FLOOR}.p.p-a`)).toBe(stale);
    expect(loadFloor().projects[0]?.messages).toHaveLength(2);
    expect(JSON.stringify(loadFloor().projects[0]?.messages)).toContain("newest");
  });

  it("brings the whole floor up to date when the window closes", () => {
    const a = project("p-a", ["one"]);
    saveFloor({ projects: [a], selectedId: "p-a" });
    const a2 = { ...a, messages: [...a.messages, sys("two")] };
    saveFloor({ projects: [a2], selectedId: "p-a" });
    saveFloor({ projects: [a2], selectedId: "p-a" }, true);
    expect(JSON.parse(disk.files.get(FLOOR) ?? "").projects[0].messages).toHaveLength(2);
  });

  it("ignores a broken project save and keeps the floor's copy", () => {
    const a = project("p-a", ["one"]);
    saveFloor({ projects: [a], selectedId: "p-a" });
    disk.files.set(`${FLOOR}.p.p-a`, "{not json");
    expect(loadFloor().projects[0]).toEqual(a);
  });

  it("writes whole again after a write failed", () => {
    const a = project("p-a");
    saveFloor({ projects: [a], selectedId: "p-a" });
    disk.fail = true;
    const a2 = { ...a, messages: [sys("x")] };
    saveFloor({ projects: [a2], selectedId: "p-a" });
    disk.fail = false;
    saveFloor({ projects: [a2], selectedId: "p-a" });
    expect(JSON.parse(disk.files.get(FLOOR) ?? "").projects[0].messages).toHaveLength(1);
  });

  it("writes whole for an id that can't be a file's name", () => {
    const odd = project("p/odd");
    saveFloor({ projects: [odd], selectedId: "p/odd" });
    saveFloor({ projects: [{ ...odd, messages: [sys("x")] }], selectedId: "p/odd" });
    expect(names()).toEqual([FLOOR]);
    expect(JSON.parse(disk.files.get(FLOOR) ?? "").projects[0].messages).toHaveLength(1);
  });
});
