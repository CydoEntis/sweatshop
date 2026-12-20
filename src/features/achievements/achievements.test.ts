import { describe, expect, it } from "vitest";
import { ACHIEVEMENTS, fraction, NO_PROGRESS, record, restoreProgress, standing, TIER_POINTS, type Feat, type Progress } from "./achievements";

const order = (over: Partial<Extract<Feat, { type: "order" }>> = {}): Feat => ({
  type: "order",
  level: 0,
  text: "tidy the road code",
  capsy: false,
  bangs: 0,
  words: 4,
  swarm: 0,
  mega: false,
  streak: 0,
  streakBefore: 0,
  bot: false,
  team: false,
  remote: false,
  ...over,
});

const run = (events: Feat[], at = new Date(2026, 11, 16, 14)) => {
  let p: Progress = NO_PROGRESS;
  const got: string[] = [];
  for (const e of events) {
    const r = record(p, e, at);
    p = r.progress;
    got.push(...r.earned.map((a) => a.id));
  }
  return { p, got };
};

describe("achievements", () => {
  it("has unique ids and a way to earn each one", () => {
    expect(new Set(ACHIEVEMENTS.map((a) => a.id)).size).toBe(ACHIEVEMENTS.length);
    for (const a of ACHIEVEMENTS.filter((x) => x.id !== "completionist")) expect(Boolean(a.goal) !== Boolean(a.when)).toBe(true);
  });

  it("earns the first order once", () => {
    const { got } = run([order(), order()]);
    expect(got.filter((id) => id === "first-order")).toHaveLength(1);
  });

  it("reads rage from an order", () => {
    const { got } = run([order({ level: 3, capsy: true, bangs: 12, words: 1, text: "FIX!!!!!!!!!!!!" })]);
    expect(got).toEqual(expect.arrayContaining(["first-caps", "stern", "livid", "unhinged", "bangs", "one-word"]));
  });

  it("counts toward goals and shows how far along they are", () => {
    const { p, got } = run(Array.from({ length: 5 }, () => ({ type: "boil" }) as Feat));
    expect(got).toEqual(expect.arrayContaining(["first-boil", "boil-5"]));
    const kettle = ACHIEVEMENTS.find((a) => a.id === "boil-25")!;
    expect(fraction(kettle, p)).toBeCloseTo(5 / 25);
  });

  it("notices the same order three times", () => {
    const { got } = run([order({ text: "Fix it" }), order({ text: "fix it" }), order({ text: "FIX IT " })]);
    expect(got).toContain("stutter");
  });

  it("measures Deep Breaths from the boil before the order", () => {
    const at = new Date(2026, 11, 16, 14);
    const boiled = record(NO_PROGRESS, { type: "boil" }, at).progress;
    expect(record(boiled, order(), new Date(at.getTime() + 30_000)).earned.map((a) => a.id)).toContain("zen-recovery");
    expect(record(boiled, order(), new Date(at.getTime() + 90_000)).earned.map((a) => a.id)).not.toContain("zen-recovery");
  });

  it("knows the time of day and the day of the week", () => {
    expect(run([order()], new Date(2026, 11, 16, 3)).got).toContain("night-owl");
    expect(run([order()], new Date(2026, 11, 19, 14)).got).toContain("weekend");
    expect(run([{ type: "boil" }], new Date(2026, 11, 14, 9)).got).toContain("monday");
  });

  it("grants the completionist only when everything else is earned", () => {
    const all = Object.fromEntries(ACHIEVEMENTS.filter((a) => a.id !== "completionist" && a.id !== "opened").map((a) => [a.id, 1]));
    const almost = { ...NO_PROGRESS, unlocked: all };
    expect(record(almost, { type: "btw" }).earned.map((a) => a.id)).not.toContain("completionist");
    expect(record(almost, { type: "opened" }).earned.map((a) => a.id)).toEqual(["opened", "completionist"]);
  });

  it("restores an old save with counters it didn't have", () => {
    const p = restoreProgress({ unlocked: { "first-order": 1 }, counts: { orders: 3 } as Progress["counts"] });
    expect(p.counts.orders).toBe(3);
    expect(p.counts.boils).toBe(0);
    expect(p.unlocked["first-order"]).toBe(1);
  });

  it("counts days in a row, and starts over after a day off", () => {
    let p: Progress = NO_PROGRESS;
    const day = (d: number) => new Date(2026, 0, d, 12);
    for (const d of [1, 1, 2, 3]) p = record(p, order(), day(d)).progress;
    expect(p.dayRun).toBe(3);
    p = record(p, order(), day(5)).progress;
    expect(p.dayRun).toBe(1);
    // Across a month's end too.
    p = record(record(p, order(), new Date(2026, 0, 31, 9)).progress, order(), new Date(2026, 1, 1, 9)).progress;
    expect(p.dayRun).toBe(2);
  });

  it("earns Flawless Tyranny only for ten perfect UNHINGED shifts in a row", () => {
    const perfect: Feat = { type: "shiftDone", helpers: 8, failed: 0, level: 3 };
    expect(run(Array(10).fill(perfect)).got).toContain("flawless-tyranny");
    const broken = [...Array(9).fill(perfect), { ...perfect, failed: 1 }, perfect];
    expect(run(broken).got).not.toContain("flawless-tyranny");
  });

  it("sums up the standing: points, today's, and the closest next", () => {
    const today = new Date(2026, 11, 16, 14);
    const { p } = run([order(), { type: "boil" }], today);
    const s = standing(p, today);
    expect(s.got.map((a) => a.id)).toEqual(expect.arrayContaining(["first-order", "first-boil"]));
    expect(s.points).toBe(s.got.reduce((n, a) => n + TIER_POINTS[a.tier], 0));
    expect(s.today).toHaveLength(s.got.length);
    expect(standing(p, new Date(2026, 11, 17)).today).toHaveLength(0);
    expect(s.next?.part).toBeGreaterThan(0);
  });
});
