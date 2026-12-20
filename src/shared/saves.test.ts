import { beforeEach, describe, expect, it, vi } from "vitest";

const disk = vi.hoisted(() => ({ files: {} as Record<string, string>, writes: [] as [string, string][], loadFails: false }));
vi.mock("./api", async (real) => ({
  ...(await real<typeof import("./api")>()),
  savesLoad: vi.fn(() => (disk.loadFails ? Promise.reject(new Error("disk on fire")) : Promise.resolve({ ...disk.files }))),
  savesWrite: vi.fn(async (name: string, text: string) => {
    await new Promise((done) => setTimeout(done, 5));
    disk.writes.push([name, text]);
    disk.files[name] = text;
  }),
  savesClear: vi.fn(() => Promise.resolve()),
}));
vi.mock("./problems", () => ({ logLine: vi.fn() }));

import { openSaves, readSave, savesSettled, writeSave } from "./saves";

const store = new Map<string, string>();
vi.stubGlobal("localStorage", {
  get length() {
    return store.size;
  },
  key: (i: number) => [...store.keys()][i] ?? null,
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => store.set(k, v),
  clear: () => store.clear(),
});

beforeEach(() => {
  disk.files = {};
  disk.writes = [];
  disk.loadFails = false;
  store.clear();
});

describe("saves", () => {
  it("move the old browser saves to files once", async () => {
    store.set("sweatshop.settings.v3", '{"a":1}');
    store.set("someone-else", "x");
    await openSaves();
    await savesSettled();
    expect(disk.files["sweatshop.settings.v3"]).toBe('{"a":1}');
    expect(disk.files["someone-else"]).toBeUndefined();
    expect(readSave("sweatshop.settings.v3")).toBe('{"a":1}');
    store.set("sweatshop.settings.v3", '{"a":0}');
    await openSaves();
    expect(readSave("sweatshop.settings.v3")).toBe('{"a":1}');
  });

  it("write only the newest text in a burst", async () => {
    await openSaves();
    await savesSettled();
    disk.writes = [];
    for (const n of [1, 2, 3, 4]) writeSave("sweatshop.floor.v3", String(n));
    expect(readSave("sweatshop.floor.v3")).toBe("4");
    await savesSettled();
    expect(disk.writes.map(([, t]) => t)).toEqual(["1", "4"]);
  });

  it("stay in the browser's storage when the files can't be read", async () => {
    disk.loadFails = true;
    store.set("sweatshop.settings.v3", "old");
    await openSaves();
    writeSave("sweatshop.settings.v3", "new");
    await savesSettled();
    expect(store.get("sweatshop.settings.v3")).toBe("new");
    expect(disk.writes).toEqual([]);
  });
});
