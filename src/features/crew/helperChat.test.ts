import { describe, expect, it } from "vitest";
import type { Helper, SessionEntry } from "../../shared/types";
import { aboutHelper, changedFiles, chatMessages, checks, cleanCommand, diffRows, duration, foldLabel, lineCounts, outputTone, repoPath, reportOf, reportPill, splitFile, statusPill, type Step } from "./helperChat";

const FOLDER = "/home/vox/dev/app";
const step = (verb: string, target: string, over: Partial<Step> = {}): Step => ({ kind: "step", callId: `${verb}${target}`, verb, target, diff: [], done: true, ...over });
const said = (text: string): SessionEntry => ({ kind: "thought", text });
const helper = (over: Partial<Helper> = {}): Helper => ({ id: "a", badge: "3304", boss: "4417", task: "Stream rows instead of buffering", status: "done", outcome: "done", log: [], tools: 0, tokens: 0, prevTokens: 0, prevAt: 0, tokensAt: 0, startedAt: 0, endedAt: 669_000, ...over });

describe("paths", () => {
  it("cuts the project folder and a worktree root", () => {
    expect(repoPath(`${FOLDER}/src/a.ts`, FOLDER)).toBe("src/a.ts");
    expect(repoPath("/home/vox/dev/app.worktrees/fix/client/src/B.tsx", FOLDER)).toBe("client/src/B.tsx");
    expect(repoPath("/home/vox/dev/app/.claude/worktrees/x/src/c.ts", "/elsewhere")).toBe("src/c.ts");
    expect(repoPath("/home/vox/notes/todo.md", FOLDER)).toBe("~/notes/todo.md");
    expect(repoPath("src/d.ts", FOLDER)).toBe("src/d.ts");
  });

  it("splits the folder from the file name", () => {
    expect(splitFile("test/map.spec.ts")).toEqual({ dir: "test/", name: "map.spec.ts" });
    expect(splitFile("README.md")).toEqual({ dir: "", name: "README.md" });
  });
});

describe("commands", () => {
  it("hides environment setup and the leading cd", () => {
    expect(cleanCommand(". /tmp/cleanenv.sh; cd /home/vox/dev/app.worktrees/x && npm test", FOLDER)).toBe("npm test");
    expect(cleanCommand(`cd ${FOLDER} && git status`, FOLDER)).toBe("git status");
    expect(cleanCommand("npm run lint", FOLDER)).toBe("npm run lint");
  });

  it("makes paths inside the command relative", () => {
    expect(cleanCommand(`cat ${FOLDER}/src/a.ts`, FOLDER)).toBe("cat src/a.ts");
    expect(cleanCommand("ls /home/vox/other", FOLDER)).toBe("ls ~/other");
  });

  it("colours output by what it says", () => {
    expect(outputTone(" ✓ test/map.spec.ts (5)")).toBe("good");
    expect(outputTone("Tests  14 passed")).toBe("good");
    expect(outputTone("FAIL test/x.spec.ts")).toBe("bad");
    expect(outputTone("> vitest run")).toBe("plain");
  });
});

describe("diffs", () => {
  it("numbers the changed lines and counts them", () => {
    const diff = ["- a", "+ b", "+ c"];
    expect(diffRows(diff)).toEqual([
      { n: 1, sign: "−", text: "a" },
      { n: 2, sign: "+", text: "b" },
      { n: 3, sign: "+", text: "c" },
    ]);
    expect(lineCounts(diff)).toEqual({ added: 2, removed: 1 });
  });
});

describe("the conversation", () => {
  it("folds back-to-back reads and searches into one line", () => {
    const log = [step("Read", `${FOLDER}/a.ts`), step("Read", `${FOLDER}/b.ts`), step("Search", "retry"), step("Read", `${FOLDER}/c.ts`)];
    const messages = chatMessages(log, FOLDER);
    expect(messages).toHaveLength(1);
    expect(messages[0]?.action).toMatchObject({ type: "fold", label: "Read 3 files, searched 1 time", names: ["a.ts", "b.ts", "retry", "c.ts"] });
  });

  it("labels reads only, and searches only", () => {
    expect(foldLabel([step("Read", "a"), step("Read", "b")])).toBe("Read 2 files");
    expect(foldLabel([step("Search", "a"), step("Search", "b")])).toBe("Searched 2 times");
    expect(foldLabel([step("Read", "a"), ...Array.from({ length: 5 }, () => step("Read", "a")), step("Search", "x"), step("Search", "y")])).toBe("Read 6 files, searched 2 times");
  });

  it("puts the words before a step over its action, and keeps a step without words alone", () => {
    const messages = chatMessages([said("Running tests."), step("Run", "npm test", { output: "Tests 3 passed" }), step("Run", "npm run lint")], FOLDER);
    expect(messages.map((m) => m.text)).toEqual(["Running tests.", undefined]);
    expect(messages[0]?.action).toMatchObject({ type: "run", command: "npm test", state: "passed", output: ["Tests 3 passed"] });
  });

  it("starts a new message when a read has its own words", () => {
    const messages = chatMessages([step("Read", "a.ts"), said("Now the other."), step("Read", "b.ts")], FOLDER);
    expect(messages).toHaveLength(2);
  });

  it("keeps words with no action after them", () => {
    expect(chatMessages([said("one"), said("two")], FOLDER).map((m) => m.text)).toEqual(["one", "two"]);
  });

  it("says Fixed for an edit right after a failed command, Wrote for a new file", () => {
    const log = [step("Run", "npm test", { failed: true }), step("Edit", "src/a.ts", { diff: ["- x", "+ y"] }), step("Edit", "src/b.ts", { diff: ["+ z"] }), step("Write", "src/c.ts", { diff: ["+ q"] })];
    expect(chatMessages(log, FOLDER).map((m) => (m.action?.type === "edit" ? m.action.verb : "run"))).toEqual(["run", "Fixed", "Edited", "Wrote"]);
  });

  it("shows a command still running as running", () => {
    expect(chatMessages([step("Run", "sleep 9", { done: false })], FOLDER)[0]?.action).toMatchObject({ state: "running" });
  });
});

describe("changes and checks", () => {
  it("joins a file's edits and counts them", () => {
    const log = [step("Edit", `${FOLDER}/src/a.ts`, { diff: ["- x", "+ y"] }), step("Edit", `${FOLDER}/src/a.ts`, { diff: ["+ z"] }), step("Edit", "src/gone.ts", { diff: ["+ n"], failed: true })];
    expect(changedFiles(log, FOLDER)).toEqual([{ path: "src/a.ts", added: 2, removed: 1, diff: diffRows(["- x", "+ y", "+ z"]) }]);
  });

  it("lists the checks it ran, the last result of each", () => {
    const log = [step("Run", "npm test", { failed: true }), step("Run", "git status"), step("Run", "npm test"), step("Run", "npm run lint", { done: false })];
    expect(checks(log, FOLDER)).toEqual([{ command: "npm test", passed: true }]);
  });
});

describe("pills", () => {
  it("formats durations", () => {
    expect(duration(7000)).toBe("7s");
    expect(duration(669_000)).toBe("11m 09s");
  });

  it("names the status in the header", () => {
    expect(statusPill(helper({ status: "working" }))).toEqual({ word: "WORKING", tone: "work" });
    expect(statusPill(helper({ status: "promoted" })).word).toBe("DONE");
    expect(statusPill(helper({ status: "home" })).word).toBe("SENT HOME");
    expect(statusPill(helper({ status: "slipped" })).word).toBe("CLEARED");
  });

  it("says how it ended once, in the report", () => {
    expect(reportPill(helper())?.text).toBe("Finished in 11m 09s");
    expect(reportPill(helper({ outcome: "failed" }))?.text).toBe("Failed after 11m 09s");
    expect(reportPill(helper({ outcome: "home" }))?.text).toBe("Sent home after 11m 09s");
    expect(reportPill(helper({ outcome: "home", fired: true }))?.text).toBe("Fired after 11m 09s");
    expect(statusPill(helper({ status: "home", fired: true }))).toEqual({ word: "FIRED", tone: "warn" });
    expect(reportPill(helper({ outcome: undefined }))).toBeUndefined();
  });
});

describe("the report", () => {
  it("has nothing while the employee works", () => {
    expect(reportOf(helper({ outcome: undefined, status: "working" }))).toBeUndefined();
  });

  it("keeps the agent's reason for stopping, and offers to hand the job back", () => {
    const r = reportOf(helper({ outcome: "stopped", status: "stopped", reason: "ran out of budget" }));
    expect(r?.why).toBe("Stopped by the agent: ran out of budget");
    expect(r?.askWords).toContain("ran out of budget");
    expect(reportOf(helper({ outcome: "stopped", status: "stopped", cutOff: true, reason: "the run ended" }))?.why).toContain("Cut off, unfinished: the run ended");
  });

  it("carries its own words for a finished job and no reason", () => {
    const r = reportOf(helper({ result: " All green. " }));
    expect(r).toMatchObject({ text: "All green.", why: undefined, askWords: undefined });
  });
});

describe("a note back to the foreman", () => {
  it("is pre-filled with the employee and its task", () => {
    expect(aboutHelper(helper(), " why so slow? ")).toBe("About employee #3304 (Stream rows instead of buffering): why so slow?");
    expect(aboutHelper(helper({ badge: "Kevin", task: "Fix it\nmore" }), "hi")).toBe("About employee Kevin (Fix it): hi");
  });
});
