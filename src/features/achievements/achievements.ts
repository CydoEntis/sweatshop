/**
 * Achievements: things the boss did, counted from what happens on the floor. Pure: the app sends
 * events in, and gets back the new progress and any achievements just earned.
 */

import type { RageLevel } from "../../shared/types";

export type Tier = "bronze" | "silver" | "gold" | "legendary" | "mythic";

/** Points for earning one, by tier. */
export const TIER_POINTS: Record<Tier, number> = { bronze: 500, silver: 2_000, gold: 10_000, legendary: 50_000, mythic: 250_000 };

/** What happened. */
export type Feat =
  | {
      type: "order";
      level: RageLevel;
      text: string;
      capsy: boolean;
      bangs: number;
      words: number;
      swarm: number;
      mega: boolean;
      streak: number;
      /** The streak before this order, to see one broken. */
      streakBefore: number;
      bot: boolean;
      team: boolean;
      remote: boolean;
      /** Spoken into the mic, and whether it was yelled. */
      voice?: { shouted: boolean };
    }
  | { type: "boil" }
  /** Shut up; how long after the order it cut in. */
  | { type: "shutUp"; msAfterOrder: number }
  /** A foreman fired, after how many of its orders. */
  | { type: "fire"; orders: number }
  | { type: "slip"; helpers: number }
  /** A shift ended: how many helpers it had and how many failed, and the order's level. */
  | { type: "shiftDone"; helpers: number; failed: number; level: RageLevel }
  | { type: "bot"; what: "built" | "fired" | "rehired" }
  | { type: "btw" }
  | { type: "project" }
  | { type: "score"; score: number }
  | { type: "tokens"; total: number }
  | { type: "opened" }
  /** The factory: a job shipped, the line cleared, or a job shipped with Sweatshop closed. */
  | { type: "factory"; what: "shipped" | "lineClear" | "nightShift" };

export type Progress = {
  /** Earned achievements and when, by id. */
  unlocked: Record<string, number>;
  counts: Record<Counter, number>;
  /** The last few orders' words, for "Did I stutter?". */
  lastOrders: string[];
  /** Calm orders in a row. */
  calmRun: number;
  lastBoilAt: number;
  /** The day the day's order count is for (local, YYYY-M-D). */
  day: string;
  dayOrders: number;
  /** Days in a row with at least one order. */
  dayRun: number;
  /** UNHINGED shifts in a row whose whole crew of 8 or more delivered. */
  flawlessRun: number;
};

const COUNTERS = [
  "orders",
  "capsOrders",
  "boils",
  "shutUps",
  "fires",
  "slips",
  "helpers",
  "botsBuilt",
  "botsFired",
  "botChats",
  "teamOrders",
  "projects",
  "voiceOrders",
  "yells",
  "unhinged",
  "bestScore",
  "tokens",
  "bestStreak",
  "failedHelpers",
] as const;
type Counter = (typeof COUNTERS)[number];

export const NO_PROGRESS: Progress = {
  unlocked: {},
  counts: Object.fromEntries(COUNTERS.map((c) => [c, 0])) as Record<Counter, number>,
  lastOrders: [],
  calmRun: 0,
  lastBoilAt: 0,
  day: "",
  dayOrders: 0,
  dayRun: 0,
  flawlessRun: 0,
};

/** What the test sees: the progress after the event, the event, and when. */
type Ctx = { p: Progress; e: Feat; at: Date };

export type Achievement = {
  id: string;
  name: string;
  desc: string;
  tier: Tier;
  group: Group;
  /** Shown as ??? until earned. */
  hidden?: boolean;
  /** A count to reach, shown as a progress bar while locked. */
  goal?: { counter: Counter; n: number };
  /** Earned by one event, when there's no count. */
  when?: (c: Ctx) => boolean;
};

export type Group = "Starting out" | "Rage" | "Streaks" | "HR" | "Bots" | "Factory" | "The grind" | "Insane" | "Hidden";
export const GROUPS: Group[] = ["Starting out", "Rage", "Streaks", "HR", "Bots", "Factory", "The grind", "Insane", "Hidden"];

type OrderFeat = Extract<Feat, { type: "order" }>;
type ShiftFeat = Extract<Feat, { type: "shiftDone" }>;

const order = (c: Ctx) => (c.e.type === "order" ? c.e : undefined);
const onOrder = (c: Ctx, test: (o: OrderFeat) => boolean) => c.e.type === "order" && test(c.e);
const onShift = (c: Ctx, test: (s: ShiftFeat) => boolean) => c.e.type === "shiftDone" && test(c.e);
const count = (counter: Counter, n: number) => ({ counter, n });

const COMPLETIONIST = "completionist";

const inGroup = (group: Group, list: Omit<Achievement, "group">[]): Achievement[] => list.map((a) => ({ ...a, group }));

export const ACHIEVEMENTS: Achievement[] = [
  ...inGroup("Starting out", [
    { id: "first-order", name: "Clocked In", desc: "Give your first order.", tier: "bronze", goal: count("orders", 1) },
    { id: "first-caps", name: "Caps Lock Is Cruise Control", desc: "Send an order typed in capitals.", tier: "bronze", goal: count("capsOrders", 1) },
    { id: "first-boil", name: "Boiling Point", desc: "Push the gauge to 100.", tier: "bronze", goal: count("boils", 1) },
    { id: "first-shutup", name: "Not Another Word", desc: "Tell a foreman to shut up mid-shift.", tier: "bronze", goal: count("shutUps", 1) },
    { id: "first-fire", name: "Pack Your Desk", desc: "Fire a foreman.", tier: "bronze", goal: count("fires", 1) },
    { id: "first-voice", name: "Inside Voice", desc: "Talk an order into the mic.", tier: "bronze", goal: count("voiceOrders", 1) },
    { id: "first-swarm", name: "Release the Interns", desc: "Send a crew of employees with /swarm.", tier: "bronze", when: (c) => (order(c)?.swarm ?? 0) >= 2 },
    { id: "first-mega", name: "Let Him Cook", desc: "Send an order with /megacook.", tier: "bronze", when: (c) => Boolean(order(c)?.mega) },
    { id: "first-btw", name: "Quick Question", desc: "Ask something on the side with /btw.", tier: "bronze", when: (c) => c.e.type === "btw" },
    { id: "projects-10", name: "Serial Founder", desc: "Start 10 projects.", tier: "silver", goal: count("projects", 10) },
    { id: "remote", name: "Long-Distance Yelling", desc: "Give an order on another machine.", tier: "silver", when: (c) => Boolean(order(c)?.remote) },
    { id: "opened", name: "Trophy Cabinet", desc: "Look at your achievements.", tier: "bronze", when: (c) => c.e.type === "opened" },
  ]),
  ...inGroup("Rage", [
    { id: "stern", name: "Stern Talking-To", desc: "Send an order at Stern.", tier: "bronze", when: (c) => (order(c)?.level ?? 0) >= 1 },
    { id: "livid", name: "Visibly Livid", desc: "Send an order at Livid.", tier: "bronze", when: (c) => (order(c)?.level ?? 0) >= 2 },
    { id: "unhinged", name: "Fully Unhinged", desc: "Send an order at UNHINGED.", tier: "silver", goal: count("unhinged", 1) },
    { id: "unhinged-50", name: "Unhinged Is a Lifestyle", desc: "Send 50 orders at UNHINGED.", tier: "gold", goal: count("unhinged", 50) },
    { id: "boil-5", name: "Kettle", desc: "Boil over 5 times.", tier: "silver", goal: count("boils", 5) },
    { id: "boil-25", name: "Pressure Cooker", desc: "Boil over 25 times.", tier: "gold", goal: count("boils", 25) },
    { id: "boil-100", name: "Meltdown Imminent", desc: "Boil over 100 times.", tier: "legendary", goal: count("boils", 100) },
    { id: "bangs", name: "Exclamation Inflation", desc: "Put 10 or more ! in one order.", tier: "bronze", when: (c) => (order(c)?.bangs ?? 0) >= 10 },
    { id: "stretch", name: "NOWWWWWWWW", desc: "Hold one letter down 8 times in a row.", tier: "bronze", when: (c) => /(\p{L})\1{7,}/u.test(order(c)?.text ?? "") },
    { id: "caps-essay", name: "All-Caps Essayist", desc: "Send a 100-word order in capitals.", tier: "silver", when: (c) => onOrder(c, (o) => o.capsy && o.words >= 100) },
    { id: "one-word", name: "Monosyllabic", desc: "One word. Capitals. Bangs. Sent.", tier: "bronze", when: (c) => onOrder(c, (o) => o.capsy && o.words === 1 && o.bangs >= 1) },
    { id: "polite-fury", name: "Polite Fury", desc: "Yell PLEASE.", tier: "bronze", when: (c) => onOrder(c, (o) => o.capsy && /\bPLEASE\b/.test(o.text)) },
    { id: "smash", name: "Keyboard Smash", desc: "Mash 7 consonants in a row.", tier: "bronze", when: (c) => /[bcdfghjklmnpqrstvwxz]{7,}/i.test(order(c)?.text ?? "") },
    { id: "yell", name: "Outside Voice", desc: "Yell an order into the mic.", tier: "silver", goal: count("yells", 1) },
    { id: "yell-25", name: "Neighbours Complained", desc: "Yell 25 orders into the mic.", tier: "gold", goal: count("yells", 25) },
    { id: "stutter", name: "Did I Stutter?", desc: "Send the same order 3 times in a row.", tier: "silver", when: (c) => c.e.type === "order" && c.p.lastOrders.length >= 3 && new Set(c.p.lastOrders.slice(-3)).size === 1 },
  ]),
  ...inGroup("Streaks", [
    { id: "streak-3", name: "On a Roll", desc: "Reach a ×3 streak.", tier: "bronze", goal: count("bestStreak", 3) },
    { id: "streak-5", name: "Combo Breaker Breaker", desc: "Reach a ×5 streak.", tier: "silver", goal: count("bestStreak", 5) },
    { id: "streak-10", name: "Unstoppable Tantrum", desc: "Reach a ×10 streak.", tier: "gold", goal: count("bestStreak", 10) },
    { id: "streak-20", name: "Seek Help", desc: "Reach a ×20 streak.", tier: "legendary", goal: count("bestStreak", 20) },
    { id: "too-polite", name: "Way Too Polite", desc: "Break a streak of 3 or more with a calm order.", tier: "bronze", when: (c) => c.e.type === "order" && c.e.streakBefore >= 3 && c.e.level === 0 },
  ]),
  ...inGroup("HR", [
    { id: "fire-5", name: "Revolving Door", desc: "Fire 5 foremen.", tier: "silver", goal: count("fires", 5) },
    { id: "fire-25", name: "HR Is Concerned", desc: "Fire 25 foremen.", tier: "gold", goal: count("fires", 25) },
    { id: "fire-100", name: "Lawsuit Pending", desc: "Fire 100 foremen.", tier: "legendary", goal: count("fires", 100) },
    { id: "probation", name: "Failed Probation", desc: "Fire a foreman before it finished a single order.", tier: "silver", when: (c) => c.e.type === "fire" && c.e.orders <= 1 },
    { id: "shutup-10", name: "Silence on the Floor", desc: "Say shut up 10 times.", tier: "silver", goal: count("shutUps", 10) },
    { id: "shutup-50", name: "Muted for Life", desc: "Say shut up 50 times.", tier: "gold", goal: count("shutUps", 50) },
    { id: "shutup-fast", name: "Didn't Even Let You Speak", desc: "Shut up a foreman within 3 seconds of the order.", tier: "silver", when: (c) => c.e.type === "shutUp" && c.e.msAfterOrder <= 3_000 },
    { id: "slip-10", name: "Go Home, All of You", desc: "Send 10 employees home.", tier: "bronze", goal: count("slips", 10) },
    { id: "helpers-100", name: "Middle Management", desc: "Hire 100 employees.", tier: "silver", goal: count("helpers", 100) },
    { id: "helpers-1000", name: "Headcount Explosion", desc: "Hire 1,000 employees.", tier: "gold", goal: count("helpers", 1_000) },
    { id: "blame-intern", name: "Blame the Intern", desc: "An employee fails.", tier: "bronze", goal: count("failedHelpers", 1) },
    { id: "meltdown", name: "Total Meltdown", desc: "Every employee in a crew of 3 or more fails.", tier: "silver", when: (c) => onShift(c, (s) => s.helpers >= 3 && s.failed === s.helpers) },
    { id: "fear-works", name: "Fear Works", desc: "An UNHINGED order whose crew of 6 or more all deliver.", tier: "gold", when: (c) => onShift(c, (s) => s.level === 3 && s.helpers >= 6 && s.failed === 0) },
  ]),
  ...inGroup("Bots", [
    { id: "bot-built", name: "It's Alive", desc: "Build a bot.", tier: "bronze", goal: count("botsBuilt", 1) },
    { id: "bot-chat", name: "Water Cooler", desc: "Send 10 messages to bots.", tier: "bronze", goal: count("botChats", 10) },
    { id: "bot-team", name: "Delegation Station", desc: "Give an order to a bot team.", tier: "silver", goal: count("teamOrders", 1) },
    { id: "bot-fired", name: "Restructuring", desc: "Fire a bot.", tier: "bronze", goal: count("botsFired", 1) },
    { id: "bot-rehired", name: "Second Chance", desc: "Rehire a fired bot.", tier: "silver", when: (c) => c.e.type === "bot" && c.e.what === "rehired" },
    { id: "bot-fired-10", name: "Robot Uprising Pending", desc: "Fire 10 bots.", tier: "gold", goal: count("botsFired", 10) },
  ]),
  ...inGroup("Factory", [
    { id: "first-ship", name: "Off the Line", desc: "The factory ships its first pull request.", tier: "bronze", when: (c) => c.e.type === "factory" && c.e.what === "shipped" },
    { id: "clear-line", name: "Clear the Line", desc: "Every station empty but Shipped.", tier: "silver", when: (c) => c.e.type === "factory" && c.e.what === "lineClear" },
    { id: "night-shift", name: "Night Shift", desc: "A job ships while Sweatshop is closed.", tier: "gold", when: (c) => c.e.type === "factory" && c.e.what === "nightShift" },
  ]),
  ...inGroup("The grind", [
    { id: "orders-100", name: "Regular", desc: "Give 100 orders.", tier: "silver", goal: count("orders", 100) },
    { id: "orders-1000", name: "Corner Office", desc: "Give 1,000 orders.", tier: "gold", goal: count("orders", 1_000) },
    { id: "overtime", name: "Overtime", desc: "Give 50 orders in one day.", tier: "silver", when: (c) => c.e.type === "order" && c.p.dayOrders >= 50 },
    { id: "night-owl", name: "3 AM Rage", desc: "Give an order between 2 and 5 in the morning.", tier: "silver", when: (c) => c.e.type === "order" && c.at.getHours() >= 2 && c.at.getHours() < 5 },
    { id: "weekend", name: "No Days Off", desc: "Give an order on a weekend.", tier: "bronze", when: (c) => c.e.type === "order" && [0, 6].includes(c.at.getDay()) },
    { id: "monday", name: "Case of the Mondays", desc: "Boil over on a Monday.", tier: "silver", when: (c) => c.e.type === "boil" && c.at.getDay() === 1 },
    { id: "score-10k", name: "Five Figures of Fury", desc: "Score 10,000.", tier: "bronze", goal: count("bestScore", 10_000) },
    { id: "score-100k", name: "Six Figures of Fury", desc: "Score 100,000.", tier: "silver", goal: count("bestScore", 100_000) },
    { id: "score-1m", name: "Rage Millionaire", desc: "Score 1,000,000.", tier: "gold", goal: count("bestScore", 1_000_000) },
    { id: "tokens-1m", name: "Token Furnace", desc: "Burn a million tokens.", tier: "silver", goal: count("tokens", 1_000_000) },
    { id: "tokens-100m", name: "Small Country's Power Bill", desc: "Burn 100 million tokens.", tier: "legendary", goal: count("tokens", 100_000_000) },
  ]),
  // Months of rage, or one perfect run. Built to be posted.
  ...inGroup("Insane", [
    { id: "orders-10k", name: "The Factory Never Sleeps", desc: "Give 10,000 orders.", tier: "mythic", goal: count("orders", 10_000) },
    { id: "unhinged-1000", name: "Clinically Unhinged", desc: "Send 1,000 orders at UNHINGED.", tier: "mythic", goal: count("unhinged", 1_000) },
    { id: "boil-1000", name: "Core Meltdown", desc: "Boil over 1,000 times.", tier: "mythic", goal: count("boils", 1_000) },
    { id: "streak-50", name: "Rage Singularity", desc: "Reach a ×50 streak.", tier: "mythic", goal: count("bestStreak", 50) },
    { id: "fire-1000", name: "Union Busted", desc: "Fire 1,000 foremen.", tier: "mythic", goal: count("fires", 1_000) },
    { id: "helpers-10k", name: "Hostile Takeover", desc: "Hire 10,000 employees.", tier: "mythic", goal: count("helpers", 10_000) },
    { id: "yell-500", name: "Lost Your Voice", desc: "Yell 500 orders into the mic.", tier: "mythic", goal: count("yells", 500) },
    { id: "score-10m", name: "Eight Figures of Fury", desc: "Score 10,000,000.", tier: "mythic", goal: count("bestScore", 10_000_000) },
    { id: "tokens-1b", name: "Dyson Sphere Required", desc: "Burn a billion tokens.", tier: "mythic", goal: count("tokens", 1_000_000_000) },
    { id: "shift-from-hell", name: "Shift From Hell", desc: "Give 300 orders in one day.", tier: "mythic", when: (c) => c.e.type === "order" && c.p.dayOrders >= 300 },
    { id: "no-days-off-30", name: "What Is Sunlight", desc: "Give orders 30 days in a row.", tier: "mythic", when: (c) => c.e.type === "order" && c.p.dayRun >= 30 },
    { id: "flawless-tyranny", name: "Flawless Tyranny", desc: "10 UNHINGED shifts in a row where a crew of 8 or more all deliver.", tier: "mythic", when: (c) => c.p.flawlessRun >= 10 },
  ]),
  ...inGroup("Hidden", [
    { id: "zen", name: "Anger Management", desc: "Send 10 calm orders in a row.", tier: "silver", hidden: true, when: (c) => c.e.type === "order" && c.p.calmRun >= 10 },
    { id: "zen-recovery", name: "Deep Breaths", desc: "Send a calm order within a minute of boiling over.", tier: "silver", hidden: true, when: (c) => c.e.type === "order" && c.e.level === 0 && c.p.lastBoilAt > 0 && c.at.getTime() - c.p.lastBoilAt <= 60_000 },
    { id: "sorry", name: "Sorry, Not Sorry", desc: "Apologise in capitals.", tier: "bronze", hidden: true, when: (c) => onOrder(c, (o) => o.capsy && /\bSORRY\b/.test(o.text)) },
    { id: "thanks", name: "Thanks, I Hate It", desc: "Say thank you in an UNHINGED order.", tier: "bronze", hidden: true, when: (c) => onOrder(c, (o) => o.level === 3 && /\bthank(s| you)\b/i.test(o.text)) },
    { id: "monk", name: "Monk Mode", desc: "Send 100 calm orders in a row.", tier: "mythic", hidden: true, when: (c) => c.e.type === "order" && c.p.calmRun >= 100 },
    { id: "yell-at-bot", name: "It's Not Personal", desc: "Yell at a bot through the mic.", tier: "silver", hidden: true, when: (c) => onOrder(c, (o) => o.bot && Boolean(o.voice?.shouted)) },
    { id: COMPLETIONIST, name: "Employee of the Month", desc: "Earn every other achievement.", tier: "legendary", hidden: true },
  ]),
];

const BY_ID = new Map(ACHIEVEMENTS.map((a) => [a.id, a]));
export const achievement = (id: string) => BY_ID.get(id);

const dayOf = (at: Date) => `${at.getFullYear()}-${at.getMonth() + 1}-${at.getDate()}`;
/** The smallest crew that counts toward "Flawless Tyranny". */
const FLAWLESS_CREW = 8;
/** Orders kept for "Did I stutter?". */
const KEPT_ORDERS = 3;

/** Days in a row with an order, after one on `at`'s day. */
function nextDayRun(p: Progress, at: Date): number {
  const day = dayOf(at);
  if (day === p.day) return p.dayRun;
  const yesterday = dayOf(new Date(at.getFullYear(), at.getMonth(), at.getDate() - 1));
  return p.day === yesterday ? p.dayRun + 1 : 1;
}

function countOrder(p: Progress, e: OrderFeat, at: Date, add: (k: Counter) => void): Partial<Progress> {
  add("orders");
  if (e.capsy) add("capsOrders");
  if (e.level === 3) add("unhinged");
  if (e.bot) add("botChats");
  if (e.team) add("teamOrders");
  if (e.voice) add("voiceOrders");
  if (e.voice?.shouted) add("yells");
  const day = dayOf(at);
  return {
    day,
    dayOrders: day === p.day ? p.dayOrders + 1 : 1,
    dayRun: nextDayRun(p, at),
    calmRun: e.level === 0 ? p.calmRun + 1 : 0,
    lastOrders: [...p.lastOrders, e.text.trim().toLowerCase()].slice(-KEPT_ORDERS),
  };
}

/** The progress after one event: counters first, then the earned achievements are read from it. */
function counted(p: Progress, e: Feat, at: Date): Progress {
  const c = { ...p.counts };
  const add = (k: Counter, n = 1) => (c[k] += n);
  const best = (k: Counter, n: number) => (c[k] = Math.max(c[k], n));
  let changed: Partial<Progress> = {};
  switch (e.type) {
    case "order":
      best("bestStreak", e.streak);
      changed = countOrder(p, e, at, add);
      break;
    case "boil":
      add("boils");
      break;
    case "shutUp":
      add("shutUps");
      break;
    case "fire":
      add("fires");
      break;
    case "slip":
      add("slips", e.helpers);
      break;
    case "shiftDone":
      add("helpers", e.helpers);
      add("failedHelpers", e.failed);
      changed = { flawlessRun: e.level === 3 && e.helpers >= FLAWLESS_CREW && e.failed === 0 ? p.flawlessRun + 1 : 0 };
      break;
    case "bot":
      if (e.what === "built") add("botsBuilt");
      if (e.what === "fired") add("botsFired");
      break;
    case "project":
      add("projects");
      break;
    case "score":
      best("bestScore", e.score);
      break;
    case "tokens":
      best("tokens", e.total);
      break;
    case "btw":
    case "opened":
      break;
  }
  return { ...p, ...changed, counts: c };
}

const earned = (a: Achievement, c: Ctx) => (a.goal ? c.p.counts[a.goal.counter] >= a.goal.n : Boolean(a.when?.(c)));

/** Applies one event. Returns the new progress and what was just earned, in list order. */
export function record(p: Progress, e: Feat, at = new Date()): { progress: Progress; earned: Achievement[] } {
  const after = counted(p, e, at);
  // A boil's time is set after the tests, so "Deep Breaths" measures from the boil before.
  const ctx: Ctx = { p: after, e, at };
  const fresh = ACHIEVEMENTS.filter((a) => a.id !== COMPLETIONIST && !after.unlocked[a.id] && earned(a, ctx));
  const unlocked = { ...after.unlocked };
  for (const a of fresh) unlocked[a.id] = at.getTime();
  const all = ACHIEVEMENTS.every((a) => a.id === COMPLETIONIST || unlocked[a.id]);
  if (all && !unlocked[COMPLETIONIST]) {
    unlocked[COMPLETIONIST] = at.getTime();
    fresh.push(BY_ID.get(COMPLETIONIST)!);
  }
  const progress = { ...after, unlocked, lastBoilAt: e.type === "boil" ? at.getTime() : after.lastBoilAt };
  return { progress, earned: fresh };
}

/** How far along a locked counted achievement is, 0 to 1. */
export function fraction(a: Achievement, p: Progress): number | undefined {
  if (!a.goal) return undefined;
  return Math.min(1, p.counts[a.goal.counter] / a.goal.n);
}

/** Old saves gain counters added since. */
export function restoreProgress(saved: Partial<Progress> | undefined): Progress {
  return { ...NO_PROGRESS, ...saved, counts: { ...NO_PROGRESS.counts, ...saved?.counts }, unlocked: { ...saved?.unlocked } };
}

const pointsOf = (list: readonly Achievement[]) => list.reduce((n, a) => n + TIER_POINTS[a.tier], 0);
export const sameDay = (t: number, now: Date) => new Date(t).toDateString() === now.toDateString();

export type Standing = { got: Achievement[]; points: number; allPoints: number; today: Achievement[]; next?: { a: Achievement; part: number } };

/** What the boss has earned and its points, what came today, and the locked one closest to done. */
export function standing(p: Progress, now: Date): Standing {
  const has = (a: Achievement) => Boolean(p.unlocked[a.id]);
  const got = ACHIEVEMENTS.filter(has);
  const next = ACHIEVEMENTS.filter((a) => !has(a) && !a.hidden)
    .map((a) => ({ a, part: fraction(a, p) ?? 0 }))
    .filter((x) => x.part > 0)
    .sort((x, y) => y.part - x.part)[0];
  return { got, points: pointsOf(got), allPoints: pointsOf(ACHIEVEMENTS), today: got.filter((a) => sameDay(p.unlocked[a.id] ?? 0, now)), next };
}
