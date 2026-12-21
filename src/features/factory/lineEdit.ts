import type { Line, LineReviewer, LineView, Pick } from "../../shared/api";

/** The stations with one agent each, in line order, and the built-in agent each starts with. */
export const STATIONS = [
  { key: "intake", n: 1, name: "Intake", does: "Reads the ticket, takes it or turns it down, rates the risk and flags the areas it touches.", builtIn: "intake" },
  { key: "spec", n: 2, name: "Blueprint", does: "Writes the plan the builder follows.", builtIn: "spec-writer" },
  { key: "build", n: 3, name: "Assembly", does: "Builds the change in its own copy of the repo. Your checks run after.", builtIn: "builder" },
  { key: "approve", n: 5, name: "Sign-off", does: "Reads the plan, the change and every review, and signs it off.", builtIn: "approver" },
] as const;
export type StationKey = (typeof STATIONS)[number]["key"];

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

/** A new reviewer, starting from the code reviewer's instructions to edit. */
export function newReviewer(line: Line, view: LineView): LineReviewer {
  const name = freshName(line.review);
  return { name, when: name, pick: { kind: "custom", text: builtInText(view, "code-reviewer") } };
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
