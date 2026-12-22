import { describe, expect, it } from "vitest";
import type { TicketSpot } from "../../shared/api";
import { badgeFor, COUNT_FRESH_MS, countDue, countProblem, formatCount, totalOf, type OpenCount } from "./openCounts";
import { begin, read, settle, type Store } from "./placeStore";
import { toggled } from "./sideState";
import { loadId, spotId } from "./tickets";

const a: TicketSpot = { tracker: "github", repo: "/work/a" };
const b: TicketSpot = { tracker: "github", repo: "/work/b" };
const linear: TicketSpot = { tracker: "linear", team: "eng" };
const plane: TicketSpot = { tracker: "plane", address: "https://p.dev/", workspace: "w", project: "web" };

describe("place keys", () => {
  it("name the tracker and the place, however the path is typed", () => {
    expect(spotId({ tracker: "github", repo: "C:\\Work\\A\\" })).toBe(spotId({ tracker: "github", repo: "c:/work/a" }));
    expect(spotId(a)).not.toBe(spotId(b));
    expect(spotId(a)).not.toBe(spotId({ tracker: "files", repo: "/work/a" }));
    expect(spotId(linear)).toBe("linear:ENG");
    expect(spotId(plane)).toBe("plane:https://p.dev|w|WEB");
  });
  it("keep a Linear project apart from its whole team", () => {
    expect(loadId({ tracker: "linear", team: "eng", project: "p1" })).not.toBe(loadId(linear));
  });
});

describe("a store keyed by place", () => {
  type Rows = { rows: string[] };
  const keyA = loadId(a);
  const keyB = loadId(b);

  it("never shows one place's rows under another, when answers arrive out of order", () => {
    let store: Store<Rows> = {};
    // The boss picks A, then quickly B; B answers first, then A's slow answer comes in.
    store = begin(store, keyA, 1);
    store = begin(store, keyB, 2);
    store = settle(store, keyB, 2, { value: { rows: ["b1", "b2"] } });
    store = settle(store, keyA, 1, { value: { rows: ["a1"] } });
    expect(read(store, keyB)?.value?.rows).toEqual(["b1", "b2"]);
    expect(read(store, keyA)?.value?.rows).toEqual(["a1"]);
    expect(read(store, loadId({ tracker: "github", repo: "/work/c" }))).toBeUndefined();
  });

  it("shows nothing for the place now selected while only the other one has answered", () => {
    let store: Store<Rows> = {};
    store = begin(store, keyA, 1);
    store = begin(store, keyB, 2);
    store = settle(store, keyA, 1, { value: { rows: ["a1"] } });
    const selected = read(store, keyB);
    expect(selected?.loading).toBe(true);
    expect(selected?.value).toBeUndefined();
  });

  it("drops an answer for a place's earlier ask once it has asked again", () => {
    let store: Store<Rows> = {};
    store = begin(store, keyA, 1);
    store = begin(store, keyA, 3); // refreshed before the first came back
    store = settle(store, keyA, 1, { value: { rows: ["old"] } });
    expect(read(store, keyA)?.value).toBeUndefined();
    expect(read(store, keyA)?.loading).toBe(true);
    store = settle(store, keyA, 3, { value: { rows: ["new"] } });
    expect(read(store, keyA)?.value?.rows).toEqual(["new"]);
    store = settle(store, keyA, 1, { error: "late failure" });
    expect(read(store, keyA)?.error).toBeUndefined();
  });

  it("keeps the last answer readable while the place asks again", () => {
    let store: Store<Rows> = {};
    store = settle(begin(store, keyA, 1), keyA, 1, { value: { rows: ["a1"] } });
    store = begin(store, keyA, 2);
    expect(read(store, keyA)).toMatchObject({ loading: true, value: { rows: ["a1"] } });
  });

  it("keeps counts per place the same way", () => {
    let counts: Store<OpenCount> = {};
    counts = begin(begin(counts, keyA, 1), keyB, 2);
    counts = settle(counts, keyB, 2, { value: { count: 7, more: false, at: 0 } });
    counts = settle(counts, keyA, 1, { error: "gh isn't installed" });
    expect(badgeFor(read(counts, keyB))).toEqual({ kind: "count", text: "7" });
    expect(badgeFor(read(counts, keyA))).toEqual({ kind: "failed", why: "The GitHub CLI isn't installed." });
    expect(badgeFor(undefined)).toEqual({ kind: "loading" });
  });
});

describe("open counts", () => {
  it("are written short", () => {
    expect([0, 7, 999, 1000, 1234, 9999, 12_000, 125_000, 1_200_000].map((n) => formatCount(n))).toEqual([
      "0", "7", "999", "1k", "1.2k", "10k", "12k", "125k", "1.2M",
    ]);
    expect(formatCount(250, true)).toBe("250+");
  });
  it("are asked again after five minutes, or never asked, but not while asking or after a failure", () => {
    const got = (at: number) => ({ req: 1, loading: false, value: { count: 1, more: false, at } });
    expect(countDue(undefined, 0)).toBe(true);
    expect(countDue(got(0), COUNT_FRESH_MS)).toBe(false);
    expect(countDue(got(0), COUNT_FRESH_MS + 1)).toBe(true);
    expect(countDue({ req: 1, loading: true }, 0)).toBe(false);
    expect(countDue({ req: 1, loading: false, error: "x" }, COUNT_FRESH_MS * 9)).toBe(false);
  });
  it("add up, saying when some are missing or only a floor", () => {
    const e = (count: number, more = false) => ({ req: 1, loading: false, value: { count, more, at: 0 } });
    expect(totalOf([e(3), e(4)])).toEqual({ count: 7, partial: false });
    expect(totalOf([e(3), undefined])).toEqual({ count: 3, partial: true });
    expect(totalOf([e(3, true)])).toEqual({ count: 3, partial: true });
  });
  it("explain a failure in plain words", () => {
    expect(countProblem("`gh api` failed: HTTP 404 Not Found")).toMatch(/can't see/);
    expect(countProblem("Linear said: boom")).toMatch(/Couldn't count/);
    expect(countProblem("could not resolve host")).toMatch(/reach/);
  });
});

describe("folded trackers", () => {
  it("toggle in and out", () => {
    expect(toggled([], "github")).toEqual(["github"]);
    expect(toggled(["github", "plane"], "github")).toEqual(["plane"]);
  });
});
