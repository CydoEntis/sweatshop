import type { Line, LineReviewer, LineView, Pick } from "../../shared/api";

/**
 * The stations with one agent each, in line order, and the built-in agent each starts with. The
 * names are the ones used everywhere in the app; the keys are `.factory/pipeline.json`'s, shared
 * with Maiker Factory, so `spec` stays `spec`.
 */
export const STATIONS = [
  { key: "intake", n: 1, name: "Intake", does: "Reads the ticket, accepts or rejects it, rates the risk and flags areas.", builtIn: "intake" },
  { key: "spec", n: 2, name: "Plan", does: "Writes the plan: files to touch, approach, tests to add. A high-risk plan waits for your OK.", builtIn: "spec-writer" },
  { key: "build", n: 3, name: "Build", does: "Builds it in its own copy of the repo (a worktree), runs your checks, then opens a draft PR.", builtIn: "builder" },
  { key: "approve", n: 5, name: "Sign-off", does: "Looks over the finished change once more, then marks the draft PR ready for you to merge.", builtIn: "approver" },
] as const;
export type StationKey = (typeof STATIONS)[number]["key"];

/** Station 4 has no agent of its own: each of its reviewers has one. */
export const REVIEW = { key: "review", n: 4, name: "Review", does: "The reviewers. Code always runs; others join when Intake flags their area. A failed review sends it back to Build." } as const;
/** The five stations in line order. */
export const LINE = [...STATIONS.slice(0, 3), REVIEW, STATIONS[3]] as const;
export type TileKey = (typeof LINE)[number]["key"];

/** Who works a station, in a word or two. */
export const workedBy = (pick: Pick) => (pick.kind === "builtIn" ? "Built-in" : pick.kind === "custom" ? "Your instructions" : "Agent file");

/** Who works a station, as the floor says it under the station's name. */
export function workerText(pick: Pick): string {
  if (pick.kind === "builtIn") return "Sweatshop's built-in agent";
  if (pick.kind === "custom") return "Your own instructions";
  return `.claude/agents/${pick.name}.md`;
}

/** Who reviews, in one line: the reviewers that always run, then those that join when flagged. */
export function reviewersText(review: LineReviewer[]): string {
  const always = review.filter((r) => r.when === null).map((r) => r.name);
  const flagged = review.filter((r) => r.when !== null).map((r) => r.name);
  const own = review.some((r) => r.pick.kind !== "builtIn") ? ", some yours" : "";
  const lead = always.length ? `${always.join(", ")} reviewer${always.length === 1 ? "" : "s"}` : "No reviewer always runs";
  return `${lead}${flagged.length ? ` + ${flagged.join(", ")} when flagged` : ""}${own}`;
}

/** What each tile on the floor says about who works it. */
export function whoWorks(line: Line, key: TileKey): string {
  return key === "review" ? reviewersText(line.review) : workerText(line[key]);
}

/** The areas Intake can flag: each reviewer with an area adds it. */
export const flaggedAreas = (line: Line) => [...new Set(line.review.flatMap((r) => (r.when ? [r.when] : [])))];

/** Sweatshop's own reviewers, and the reviewer name each is first given. */
export const REVIEWER_BUILT_INS = [
  { name: "code-reviewer", label: "code reviewer", reviewer: "code" },
  { name: "reviewer-security", label: "security reviewer", reviewer: "security" },
  { name: "reviewer-ui", label: "UI reviewer", reviewer: "ui" },
] as const;

export const CODE_REVIEWER = "code";
const BUILT_IN = "builtIn:";
const REPO = "repo:";
export const CUSTOM = "custom";

/** A pick as one value for a dropdown. */
export function pickValue(pick: Pick): string {
  if (pick.kind === "builtIn") return BUILT_IN + pick.name;
  if (pick.kind === "repo") return REPO + pick.name;
  return CUSTOM;
}

export const builtInText = (view: LineView, name: string) => view.builtIn.find((b) => b.name === name)?.instructions ?? "";

/** The instructions a pick shows: the built-in's, the written ones, or none for a repo file. */
export function shownText(view: LineView, pick: Pick): string | undefined {
  if (pick.kind === "builtIn") return builtInText(view, pick.name);
  if (pick.kind === "custom") return pick.text;
  return undefined;
}

/** The pick a dropdown value means. Switching to written instructions starts from what was shown. */
export function pickFrom(value: string, current: Pick, view: LineView): Pick {
  if (value.startsWith(BUILT_IN)) return { kind: "builtIn", name: value.slice(BUILT_IN.length) };
  if (value.startsWith(REPO)) return { kind: "repo", name: value.slice(REPO.length) };
  if (current.kind === "custom") return current;
  return { kind: "custom", text: shownText(view, current) ?? "" };
}

/** A name for a new reviewer no other reviewer has. */
export function freshName(review: LineReviewer[], base = "extra"): string {
  const taken = new Set(review.map((r) => r.name));
  if (!taken.has(base)) return base;
  let n = 2;
  while (taken.has(`${base}-${n}`)) n++;
  return `${base}-${n}`;
}

/** The built-in a reviewer starts with: Sweatshop's own reviewer for its area, else the code reviewer. */
export const builtInFor = (name: string) => REVIEWER_BUILT_INS.find((b) => b.reviewer === name)?.name ?? "code-reviewer";

/** A new reviewer, joining when Intake flags `when` (its own name by default). */
export function newReviewer(line: Line, name = "", when?: string): LineReviewer {
  const fresh = name || freshName(line.review);
  return { name: fresh, when: when ?? fresh, pick: { kind: "builtIn", name: builtInFor(fresh) } };
}

/** Reviewer names and areas are lowercase letters, digits and dashes, like the engine wants. */
export const plainName = (text: string) => /^[a-z][a-z0-9-]*$/.test(text);

/** What's wrong with the line before it's saved, if anything. */
export function lineProblem(line: Line): string | undefined {
  const names = line.review.map((r) => r.name);
  const bad = line.review.find((r) => !plainName(r.name) || r.name === "gate" || (r.when !== null && !plainName(r.when)));
  if (bad) return `Reviewer names and areas are lowercase letters, digits and dashes ("${bad.name || "a blank name"}").`;
  const twice = names.find((n, i) => names.indexOf(n) !== i);
  if (twice) return `Two reviewers are named "${twice}".`;
  const empty = [...STATIONS.map((s) => line[s.key]), ...line.review.map((r) => r.pick)].some((p) => p.kind === "custom" && !p.text.trim());
  if (empty) return "Written instructions can't be empty.";
  return undefined;
}

export const sameLine = (a: Line | undefined, b: Line | undefined) => JSON.stringify(a) === JSON.stringify(b);
