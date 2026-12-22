import type { FactoryStage, FloorView, JobView, Mark, RepoView } from "../../shared/api";

/**
 * The seven bins of the line, in order, by the one set of names the whole app uses. Waiting on you
 * sits between Sign-off and Shipped. The ids are the engine's stage names in job.json, which Maiker
 * Factory reads too, so they stay as they are.
 */
export const LANES = [
  { id: "intake", n: "01", name: "Intake", does: "Reads the ticket, rates the risk" },
  { id: "spec", n: "02", name: "Plan", does: "Writes the plan" },
  { id: "build", n: "03", name: "Build", does: "Builds, runs your checks, opens a draft PR" },
  { id: "review", n: "04", name: "Review", does: "Reviewers judge the change" },
  { id: "approve", n: "05", name: "Sign-off", does: "Marks the PR ready" },
  { id: "needs-human", n: "06", name: "Waiting on you", does: "Needs a human" },
  { id: "done", n: "07", name: "Shipped", does: "Pull requests out" },
] as const satisfies readonly { id: FactoryStage; n: string; name: string; does: string }[];

export type LaneId = (typeof LANES)[number]["id"];

/** Every job on the floor, with the repo it belongs to. */
export type FloorJob = { view: JobView; repo: RepoView };

export type CardState =
  | { kind: "broken"; why: string }
  | { kind: "reading" }
  | { kind: "unread"; why: string }
  | { kind: "working"; doing: string; since: number | null }
  | { kind: "queued"; why: string }
  | { kind: "waiting"; reason: string; note: string | null }
  | { kind: "sentBack"; round: number }
  | { kind: "stalled"; why: string }
  | { kind: "shipped" }
  | { kind: "closed"; why: string };

/** What a station is doing while its agent works. */
const DOING: Record<FactoryStage, string> = {
  intake: "Sizing it up",
  spec: "Writing the plan",
  build: "Building",
  review: "Reviewers reading",
  approve: "Final check",
  "needs-human": "",
  done: "",
};

export const GATE = "gate";

export function allJobs(view: FloorView | undefined, repo?: string): FloorJob[] {
  return (view?.repos ?? []).filter((r) => !repo || r.settings.path === repo).flatMap((r) => r.jobs.map((v) => ({ view: v, repo: r })));
}

export const laneOf = (v: JobView): LaneId => v.job?.stage ?? "intake";

/** Why a held job isn't moving, when nothing is wrong with it. */
export function holdReason(view: FloorView): string | undefined {
  const { floor } = view;
  if (floor.paused) return "Paused";
  if (floor.waitingUntil && floor.waitingUntil * 1000 > Date.now()) return "Waiting out a usage limit";
  if (floor.budget != null && view.spent >= floor.budget) return "Today's budget is spent";
  return undefined;
}

const roundFailed = (round: Record<string, Mark> | undefined) => Boolean(round && Object.values(round).includes("fail"));

export function cardState(v: JobView, active: boolean, held: string | undefined): CardState {
  const job = v.job;
  if (!job) return { kind: "broken", why: v.broken ?? "job.json can't be read" };
  if (v.notes.stalled) return { kind: "stalled", why: v.notes.stalled };
  if (job.stage === "done") {
    if (job.outcome === "ready" || job.outcome === "merged") return { kind: "shipped" };
    return { kind: "closed", why: job.outcome === "rejected" ? "Rejected at intake" : "Closed" };
  }
  if (job.stage === "needs-human") {
    if (v.needsTicket) return { kind: "unread", why: job.needs_human?.note ?? "The agent couldn't read the ticket." };
    return { kind: "waiting", reason: waitReason(v), note: job.needs_human?.note ?? null };
  }
  if (job.stage === "intake" && !job.files.includes("issue.md")) return active ? { kind: "reading" } : { kind: "queued", why: held ?? "Waiting for a free slot" };
  const rounds = job.rounds;
  const current = rounds.at(-1);
  if (job.stage === "build" && rounds.length > 1 && (!current || Object.keys(current).length === 0) && roundFailed(rounds.at(-2)) && !active) {
    return { kind: "sentBack", round: rounds.length };
  }
  if (!active) return { kind: "queued", why: held ?? "Waiting for a free slot" };
  const checking = job.stage === "build" && job.files.includes(`round-${rounds.length}/build.md`) && !current?.[GATE];
  const run = v.notes.runs.at(-1);
  return { kind: "working", doing: checking ? "Running checks" : DOING[job.stage], since: run ? run.started * 1000 : null };
}

/** The bold line on a waiting card: why it needs the user. */
export function waitReason(v: JobView): string {
  const job = v.job;
  const waiting = job?.needs_human;
  if (!job || !waiting) return "Needs you";
  if (waiting.reason === "spec-approval") return job.risk === "high" ? "Risky plan" : "Plan to approve";
  if (waiting.reason === "round-cap") return `Failed review ${job.rounds.length - v.notes.roundsSeen} times`;
  return "A question";
}

/** A reviewer's chip label: `code` → Code, `ui` → UI, `security` → SEC; the gate is the checks. */
export function chipName(name: string): string {
  const bare = name.replace(/^review-/, "");
  if (bare === GATE) return "Checks";
  if (bare === "ui") return "UI";
  if (bare === "security") return "SEC";
  return bare.charAt(0).toUpperCase() + bare.slice(1);
}

/** The pull request's page, when the repo is on GitHub. */
export const prLink = (repo: RepoView, pr: number | null) => (repo.web && pr ? `${repo.web}/pull/${pr}` : undefined);

/** Midnight today, local time: "shipped today" counts from here. */
export function todayStart(now = new Date()): number {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export const isShipped = (v: JobView) => v.job?.stage === "done" && (v.job.outcome === "ready" || v.job.outcome === "merged");

export type Tally = { shippedToday: number; running: number; waiting: number; stalled: number };

export function tally(jobs: FloorJob[], active: string[], now = Date.now()): Tally {
  const since = todayStart(new Date(now));
  return {
    shippedToday: jobs.filter(({ view }) => isShipped(view) && (view.notes.finished ?? 0) * 1000 >= since).length,
    running: jobs.filter(({ view }) => active.includes(view.dir)).length,
    waiting: jobs.filter(({ view }) => view.job?.stage === "needs-human" && !view.notes.stalled).length,
    stalled: jobs.filter(({ view }) => view.notes.stalled || view.broken).length,
  };
}

/** "N running · N waiting" for a repo row. */
export function repoLine(repo: RepoView, active: string[]): { running: number; waiting: number } {
  const jobs = repo.jobs;
  return {
    running: jobs.filter((v) => active.includes(v.dir)).length,
    waiting: jobs.filter((v) => v.job?.stage === "needs-human" && !v.notes.stalled).length,
  };
}

/** Points for a ship: a flat payout, more for a clean review, times the run of ships. */
export const SHIP_POINTS = 1200;
export const CLEAN_BONUS = 400;
const MULT_STEP = 0.5;
const MULT_MAX = 3;
export const MULT_WINDOW_MS = 2 * 60 * 1000;

export function shipBonuses(v: JobView): { label: string; points: number }[] {
  const key = v.job ? jobLabel(v) : "a job";
  const clean = (v.job?.rounds.length ?? 0) <= 1;
  return [{ label: `Shipped ${key}`, points: SHIP_POINTS }, ...(clean ? [{ label: "Clean review", points: CLEAN_BONUS }] : [])];
}

/** The multiplier after a ship: ×1.5 for each ship within two minutes of the last, up to ×3. */
export const nextMult = (mult: number, lastShipAt: number, now: number) => (now - lastShipAt <= MULT_WINDOW_MS ? Math.min(mult + MULT_STEP, MULT_MAX) : 1);

/** What changed between two reads of the floor, for toasts, score and achievements. */
export type FloorChange = { waiting: FloorJob[]; unread: FloorJob[]; shipped: FloorJob[]; sentBack: FloorJob[]; lineCleared: boolean };

export function changes(before: FloorJob[], after: FloorJob[]): FloorChange {
  const was = new Map(before.map((j) => [j.view.dir, j.view]));
  const entered = (test: (v: JobView) => boolean) => after.filter(({ view }) => test(view) && !test(was.get(view.dir) ?? ({ ...view, job: null } as JobView)));
  const inLine = (jobs: FloorJob[]) => jobs.filter(({ view }) => view.job && view.job.stage !== "done").length;
  return {
    waiting: entered((v) => v.job?.stage === "needs-human" && !v.needsTicket),
    unread: entered((v) => v.job?.stage === "needs-human" && v.needsTicket),
    shipped: entered(isShipped),
    sentBack: entered((v) => v.job?.stage === "build" && v.job.rounds.length > 1 && roundFailed(v.job.rounds.at(-2)) && Object.keys(v.job.rounds.at(-1) ?? {}).length === 0),
    lineCleared: inLine(before) > 0 && inLine(after) === 0 && after.some(({ view }) => isShipped(view)),
  };
}

/** Ships that landed while Sweatshop was closed: finished after the window last looked. */
export const shippedSince = (jobs: FloorJob[], lastSeen: number) => jobs.filter(({ view }) => isShipped(view) && (view.notes.finished ?? 0) * 1000 > lastSeen);

const planWaits = (v: JobView) => v.job?.needs_human?.reason === "spec-approval";
/** Where the job goes on from: the one stage the engine offers besides closing it. */
const goOnTo = (v: JobView) => v.choices.find((c) => c.to !== "done" && c.to !== "build")?.to ?? v.choices.find((c) => c.to !== "done")?.to;

/** The go-ahead: build the approved plan, or try the stage again. */
export const approveTo = (v: JobView): FactoryStage | undefined => (planWaits(v) ? "build" : goOnTo(v));

/** A send-back goes to the plan when the plan was what waited, else back where it came from. */
export const sendBackTo = (v: JobView): FactoryStage | undefined => goOnTo(v);

/** A job's files grouped by the station that wrote them, in line order. */
export function fileGroups(files: string[]): { name: string; files: string[] }[] {
  const round = (f: string) => Number(/^round-(\d+)\//.exec(f)?.[1] ?? 0);
  const inRounds = (test: (base: string) => boolean) => files.filter((f) => round(f) > 0 && test(f.split("/").pop() ?? "")).sort((a, b) => round(a) - round(b) || a.localeCompare(b));
  const groups = [
    { name: "Ticket", files: files.filter((f) => f === "issue.md") },
    { name: "01 Intake", files: files.filter((f) => f.startsWith("intake")) },
    { name: "02 Plan", files: files.filter((f) => f.startsWith("spec")) },
    { name: "03 Build", files: inRounds((b) => b === "build.md" || b === "checks.md") },
    { name: "04 Review", files: inRounds((b) => b.startsWith("review-")) },
    { name: "Your notes", files: files.filter((f) => f === "feedback.md") },
    { name: "05 Sign-off", files: files.filter((f) => f === "decision.md") },
  ];
  return groups.filter((g) => g.files.length);
}

/** How a ticket's id reads: `#93` for a GitHub issue, `ENG-412` for the rest. */
export const ticketLabel = (source: string | undefined, key: string | undefined) => (key ? (source === "github" && !key.startsWith("#") ? `#${key}` : key) : "?");

export const jobLabel = (v: JobView) => ticketLabel(v.job?.ticket.source, v.job?.ticket.key);

/** Where a listed ticket already is on the line, if it is: the newest job for it in that repo. */
export function onLine(jobs: FloorJob[], repo: string, source: string, key: string): FloorJob | undefined {
  return jobs.filter(({ view, repo: r }) => r.settings.path === repo && view.job?.ticket.source === source && view.job.ticket.key === key).at(-1);
}
