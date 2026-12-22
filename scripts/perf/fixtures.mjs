// Realistic fixtures for the Tauri command layer. Built fresh on every run so times are "now".
const H = 3600_000;
const D = 24 * H;

const look = (head, eyes, mouth, top, holding, paint, wear = "Worn") => ({ head, eyes, mouth, top, holding, paint, wear });
const NO_RECORD = { orders: 0, tokens: 0, fired: 0 };

export function makeBots(now) {
  return makeBots0(now).map((b) => ({ personality: b.instructions || "", tag: { low: "Fast", high: "Careful", medium: "Cheap" }[b.effort] ?? "Fast", ...b }));
}
function makeBots0(now) {
  return [
    {
      id: "intern", from: "intern", name: "The Intern", line: "Overeager. Asks too many questions.",
      instructions: "## How they work\n- Move fast: do the simplest thing that works, and say what you skipped.\n- Narrate what you're doing, and ask one eager question if something is unclear.\n\n## When they're done\n- Say what changed in one line.\n- List anything you skipped.",
      provider: "claude", model: "sonnet", effort: "low",
      look: look("Dome", "Panicked", "Forced smile", "Propeller cap", "Name badge", "#C9A227"),
      status: "hire", record: { orders: 6, tokens: 92_000, fired: 0 },
      lines: { hired: "OMG yes!! Where do I start?", fired: "Oh. Okay. Can I still keep the badge?", rehired: "I'm back!! I've been practising!" },
    },
    {
      id: "bot-grinder", name: "Grinder", line: "Reviews every PR like it owes him money.",
      instructions: "## How they work\n- Read the whole diff before commenting; never approve on the title alone.\n- Run `pnpm typecheck` and `pnpm test` before saying anything is fine.\n- Prefer one blocking comment with a fix over five nits.\n\n## Rules\n- Never touch files outside the change under review.\n- Quote the line you are talking about.\n\n## When they're done\n- A verdict: ship it, fix these, or rethink it.\n- The commands you ran and what they printed.",
      provider: "claude", model: "opus", effort: "high",
      look: look("Old TV", "Cracked goggles", "Frown", "Welding mask", "Clipboard", "#B8433B", "Beat up"),
      status: "bench",
      record: { orders: 14, tokens: 482_000, fired: 1, recent: [
        { title: "Review: voice runtime barge-in fix", where: "voice-runtime", at: now - 3 * H, ok: true },
        { title: "Review: dashboard filters", where: "dashboards", at: now - 1 * D, ok: false },
      ] },
      lines: { hired: "Show me the diff.", fired: "Your loss.", rehired: "Back for more punishment?" },
    },
    {
      id: "owl", from: "owl", name: "Night Owl", line: "Wakes at 2am with the answer.",
      instructions: "",
      provider: "codex", model: "gpt-5", effort: "medium",
      look: look("Bulb", "Barely awake", "Wobbly", "Ear tufts", "Coffee mug", "#7A5BC2"),
      status: "hire", record: { orders: 3, tokens: 61_000, fired: 0 },
      lines: { hired: "Hoo. What's broken.", fired: "Fine. Sleeping.", rehired: "Insomnia brought me back." },
    },
  ];
}

const reply = (o) => ({
  kind: "reply", tools: [], crew: [], done: true, shift: 1, provider: "claude", ...o,
});

export function makeProjects(now) {
  const base = (o) => ({
    noProject: false, provider: "claude", model: "", branch: { mode: "stay", branch: "", pull: false, worktree: false },
    branches: ["main", "dev", "fix/barge-in"], isRepo: true, fresh: false, fired: [], tokens: 0, costUsd: 0,
    warned: false, depts: false, sandbox: "off", ...o,
  });
  const chat = base({
    id: "p-voice", name: "voice-runtime", folder: "/home/dev/code/voice-runtime", root: "/home/dev/code/voice-runtime",
    currentBranch: "dev", tokens: 184_300, costUsd: 3.42,
    foreman: { badge: "Dale", shouts: 0, sessionId: "sess-1" },
    messages: [
      { kind: "order", id: "o1", words: "The barge-in handler drops the first 200ms of the caller's speech when the agent is mid-sentence. Find out why and fix it.", sent: "…", added: [], level: 1, points: 40, mult: 1, mods: { swarm: 0, max: false, mega: false, cook: false, overtime: false }, model: "opus", images: [] },
      reply({
        id: "r1", who: "Dale", shift: 1, title: "Fix barge-in dropping the first 200ms", startedAt: now - 50 * 60_000, endedAt: now - 41 * 60_000,
        text: "Found it. `BargeInHandler.onSpeechStart` cancels the TTS stream **before** it flushes the VAD ring buffer, so the audio captured while the cancel was in flight is thrown away.\n\nThe fix is to flush the buffer first, then cancel:\n\n```ts\nasync onSpeechStart(frame: AudioFrame) {\n  const pre = this.vad.drainRing(); // keep the lead-in\n  await this.tts.cancel();\n  this.stt.push(pre, frame);\n}\n```\n\n- Added a regression test with a 180ms lead-in fixture\n- `pnpm test` passes (212 tests)\n- Left the jitter-buffer size alone; it is a separate problem",
        tools: [{ name: "Read", detail: "src/runtime/bargeIn.ts" }, { name: "Edit", detail: "src/runtime/bargeIn.ts" }, { name: "Bash", detail: "pnpm test" }],
        changed: { top: "/home/dev/code/voice-runtime", more: false, before: "aaa111", after: "bbb222", files: [
          { path: "src/runtime/bargeIn.ts", gone: false, added: 6, removed: 2 },
          { path: "src/runtime/bargeIn.test.ts", gone: false, new: true, added: 41, removed: 0 },
        ] },
      }),
      { kind: "order", id: "o2", words: "Nice. Can you also check whether the same ordering bug exists in the phone-bridge path?", sent: "…", added: [], level: 0, points: 20, mult: 1, mods: { swarm: 0, max: false, mega: false, cook: false, overtime: false }, model: "opus", images: [] },
      reply({
        id: "r2", who: "Dale", shift: 2, title: "Check the phone bridge", startedAt: now - 30 * 60_000, endedAt: now - 24 * 60_000,
        text: "It does, in a milder form. `PhoneBridge.handleBarge` cancels first, but the SIP jitter buffer already holds 20ms frames, so only ~40ms is lost. I applied the same drain-then-cancel order there.\n\n| Path | Lost before | Lost after |\n| --- | --- | --- |\n| Web | ~200ms | 0 |\n| Phone | ~40ms | 0 |\n\n| What | Status | Ring |\n|---|---|---|\n| Step tabs under the header, one badge, no stray \"`</`\" | Done | On dev since 7:30 AM ET |\n| AI caller, dashboard half: a \"Let AI play the caller\" choice before the call; you watch and listen | Merged at 7:40 AM ET | Dev deploy running now |\n| AI caller, voice platform half: the AI that actually speaks on the call | Checks still running (voice platform PR #2450) | Merges into the voice platform's dev branch when they pass |\n| The four voice changes: reply times, tester and version stamps, transfer details, testing a draft prompt | All merged | The voice dev box is running three; testing a draft prompt still needs a redeploy |",
        tools: [{ name: "Grep", detail: "handleBarge" }, { name: "Edit", detail: "src/bridge/phone.ts" }],
      }),

      { kind: "order", id: "o3", words: "Fix both and tell me where we are.", sent: "…", added: [], level: 0, points: 20, mult: 1, mods: { swarm: 0, max: false, mega: false, cook: false, overtime: false }, model: "opus", images: [] },
      reply({ id: "r3", who: "Dale", shift: 3, title: "Fix both", startedAt: now - 20 * 60_000, endedAt: now - 10 * 60_000, text: "The internet's back, so I'm restarting the three builders.\n\nReading the handler and the phone bridge before I answer.\n\n## Result\n\nBoth paths now drain the ring buffer before cancelling TTS, and the regression tests pass.\n\n## What changed\n\n- Web handler flushes the VAD ring first\n- Phone bridge drains the SIP jitter buffer first\n- Added two fixtures with a 180ms lead-in\n\n## What I left alone\n\n- The jitter-buffer size, which is a separate problem\n- The retry loop in `PhoneBridge.reconnect`\n\n**Bottom line:** the first 200ms of caller speech is no longer dropped on either path. Merge when CI is green.", marks: [58, 117],
        tools: [{ name: "Read", detail: "src/runtime/bargeIn.ts" }, { name: "Read", detail: "src/bridge/phone.ts" }, { name: "Bash", detail: "pnpm test" }],
        crew: [{ id: 'a', badge: '4120', boss: 'Dale', task: 'Fix the web barge-in handler', status: 'done', outcome: 'done', log: [], tools: 6, tokens: 12000, prevTokens: 0, prevAt: 0, tokensAt: 0, startedAt: now - 20*60_000, endedAt: now - 20*60_000 + 95000,  },{ id: 'b', badge: '7731', boss: 'Dale', task: 'Fix the phone bridge and add the jitter fixture\\nthen run it', status: 'done', outcome: 'done', log: [], tools: 6, tokens: 12000, prevTokens: 0, prevAt: 0, tokensAt: 0, startedAt: now - 20*60_000, endedAt: now - 20*60_000 + 203000,  },{ id: 'c', badge: '2044', boss: 'Dale', task: 'Check the retry loop for the same bug', status: 'stopped', outcome: 'stopped', log: [], tools: 6, tokens: 12000, prevTokens: 0, prevAt: 0, tokensAt: 0, startedAt: now - 20*60_000, endedAt: now - 20*60_000 + 41000, reason: 'ran out of context',  }] }),
    ],
  });
  const second = base({ id: "p-dash", name: "dashboards", folder: "/home/dev/code/dashboards", root: "/home/dev/code/dashboards", currentBranch: "main", foreman: { badge: "Mabel", shouts: 0 },
    messages: [
      { kind: "order", id: "o9", words: "Add a date-range filter to the call volume chart.", sent: "…", added: [], level: 0, points: 20, mult: 1, mods: { swarm: 0, max: false, mega: false, cook: false, overtime: false }, model: "sonnet", images: [] },
      reply({ id: "r9", who: "Mabel", shift: 1, title: "Date-range filter", text: "Done. The chart now takes `from` and `to` query params and the picker sits above the legend.", startedAt: now - 2 * H, endedAt: now - 2 * H + 300_000 }),
    ] });
  const third = base({ id: "p-docs", name: "example-docs", folder: "/home/dev/code/example-docs", root: "/home/dev/code/example-docs", currentBranch: "main", foreman: { badge: "Stan", shouts: 0 }, messages: [] });
  const botChat = base({ id: "p-bot-grinder", name: "Grinder", bot: "bot-grinder", folder: "/home/dev/.sweatshop/bots/bot-grinder", root: "/home/dev/.sweatshop/bots/bot-grinder", isRepo: false, branches: [], currentBranch: undefined, foreman: { badge: "Grinder", shouts: 0 },
    messages: [{ kind: "sys", id: "s1", text: "Grinder is on the job." }] });
  return [chat, second, third, botChat];
}

export function makeSaves(now, theme) {
  const projects = makeProjects(now);
  const settings = { theme, onboarded: true, effects: "low", sound: false, shake: false, words: false, popups: false };
  const notify = { inApp: false, desktop: false };
  return {
    "sweatshop.moved-to-files": String(now),
    "sweatshop.floor.v3": JSON.stringify({ projects, selectedId: "p-voice" }),
    "sweatshop.settings.v3": JSON.stringify({ ...settings, notify: { ...notify, inApp: false } }),
    "sweatshop.bots.v1": JSON.stringify(makeBots(now)),
    "sweatshop.stats.v2": JSON.stringify({ score: 12840, streak: 3, bestStreak: 7, boils: 2, lastReplyAt: now - 24 * 60_000, helpersHired: 5, slips: 1, foremenFired: 0 }),
    "sweatshop.recent.v1": JSON.stringify(projects.filter((p) => !p.bot).map((p) => p.folder)),
    "sweatshop.connections.v1": JSON.stringify({ linear: { who: "Dev User (dev@example.com)", off: [] } }),
    "sweatshop.hints": JSON.stringify({ seen: [], off: true }),
    "sweatshop.factory.seen": String(now),
  };
}

// ---------- factory ----------
const LONG_ERR =
  "Build station exited with code 1 after 3 attempts.\n\nerror TS2345: Argument of type 'AudioFrame | undefined' is not assignable to parameter of type 'AudioFrame'.\n  Type 'undefined' is not assignable to type 'AudioFrame'.\n    at src/runtime/jitterBuffer.ts:118:24\n    at processTicksAndRejections (node:internal/process/task_queues:95:5)\n\nThe checks command `pnpm typecheck && pnpm test` failed in round 3. The agent tried widening the type, adding a guard, and finally casting, and the checks still reported 14 failing tests in packages/audio-core. Retrying would repeat the same failures; the job is stalled until someone reads the log in round-3/build.md.";

export function makeFloor(now) {
  const sec = (ms) => Math.floor(ms / 1000);
  const repoA = "/home/dev/code/voice-runtime";
  const repoB = "/home/dev/code/dashboards";
  const notes = (o = {}) => ({ stalled: null, runs: [], finished: null, roundsSeen: 0, ...o });
  const run = (label, started, tokens = 42_000) => ({ label, runId: `run-${label}-${started}`, provider: "claude", started: sec(started), tokens });
  const job = (repo, n, key, title, stage, o = {}) => {
    const dir = `${repo}/.factory/jobs/${n}-${key.toLowerCase()}`;
    return {
      dir, broken: null, reviewers: o.reviewers ?? ["code", "ui"], choices: o.choices ?? [], needsTicket: false,
      notes: notes(o.notes),
      job: {
        id: `${n}-${key}`, slug: `${n}-${key.toLowerCase()}`, title,
        ticket: { source: o.source ?? "linear", key, url: `https://linear.app/example/issue/${key}` },
        stage, risk: o.risk ?? "low", flags: o.flags ?? [], pr: o.pr ?? null, branch: o.branch ?? null,
        rounds: o.rounds ?? [], tokens: o.tokens ?? 30_000, elapsed_s: o.elapsed ?? 600,
        needs_human: o.needs ?? null, outcome: o.outcome ?? null, files: o.files ?? ["issue.md"],
      },
    };
  };
  const jobsA = [
    job(repoA, 1, "VR-41", "Voice runtime drops first 200ms on barge-in", "intake", { notes: { runs: [run("Intake", now - 40_000, 4_000)] } }),
    job(repoA, 2, "VR-38", "Stream TTS audio in 20ms chunks to cut time-to-first-byte", "spec", { files: ["issue.md"], risk: "medium", notes: { runs: [run("Plan", now - 3 * 60_000, 18_000)] } }),
    job(repoA, 3, "VR-35", "Reconnect the realtime socket after a mobile network handoff", "build", {
      files: ["issue.md", "spec.md", "round-1/build.md"], risk: "medium", flags: ["touches-audio"], branch: "factory/vr-35", pr: 212,
      rounds: [{ gate: "running" }], tokens: 188_000, notes: { runs: [run("Build", now - 9 * 60_000, 120_000)] },
    }),
    job(repoA, 4, "VR-29", "Replace the jitter buffer with an adaptive one", "build", {
      files: ["issue.md", "spec.md", "round-3/build.md"], risk: "high", flags: ["touches-audio", "perf"], branch: "factory/vr-29", pr: 207,
      rounds: [{ gate: "fail" }, { gate: "fail" }, { gate: "fail" }], tokens: 612_000, elapsed: 5400,
      notes: { stalled: LONG_ERR, runs: [run("Build", now - 2 * H, 210_000)], roundsSeen: 3 },
    }),
    job(repoA, 5, "VR-33", "Add a hold-music fallback when the TTS provider times out", "review", {
      files: ["issue.md", "spec.md", "round-1/build.md", "round-1/review-code.md"], risk: "low", branch: "factory/vr-33", pr: 214, reviewers: ["code", "ui", "security"],
      rounds: [{ gate: "pass", "review-code": "pass", "review-ui": "running", "review-security": "running" }], tokens: 241_000, elapsed: 2100,
      notes: { runs: [run("Review", now - 4 * 60_000, 31_000)] },
    }),
  ];
  const jobsB = [
    job(repoB, 1, "DASH-12", "Add a date-range filter to the call volume chart", "approve", {
      files: ["issue.md", "spec.md", "round-1/build.md", "round-1/review-code.md"], branch: "factory/dash-12", pr: 88,
      rounds: [{ gate: "pass", "review-code": "pass", "review-ui": "pass" }], tokens: 156_000, elapsed: 1800, notes: { runs: [run("Sign-off", now - 90_000, 6_000)] },
    }),
    job(repoB, 2, "DASH-9", "Migrate the billing dashboard off the deprecated charts API", "needs-human", {
      files: ["issue.md", "spec.md"], risk: "high", flags: ["billing", "migration"],
      needs: { from: "spec", reason: "spec-approval", note: "The plan removes the legacy /v1/charts endpoint in the same PR as the migration. That makes rollback impossible without a revert, and invoice exports still call it. Approve the plan as written, or send it back to split the removal into a follow-up?" },
      choices: [{ to: "build", label: "Approve the plan" }, { to: "spec", label: "Send back to plan" }], tokens: 54_000, elapsed: 900,
    }),
    job(repoB, 3, "DASH-7", "Dark-mode contrast on the usage table", "needs-human", {
      files: ["issue.md", "spec.md", "round-1/build.md", "round-2/build.md", "round-3/build.md"], risk: "medium", branch: "factory/dash-7", pr: 84,
      rounds: [{ gate: "pass", "review-ui": "fail" }, { gate: "pass", "review-ui": "fail" }, { gate: "pass", "review-ui": "fail" }],
      needs: { from: "review", reason: "round-cap", note: "The UI reviewer rejected the change three times: the muted row text stays below 4.5:1 against the zebra stripe in the dark theme, and the agent keeps adjusting the wrong token (--text-3 instead of --row-alt)." },
      choices: [{ to: "build", label: "Send back to build" }, { to: "approve", label: "Sign it off anyway" }], tokens: 402_000, elapsed: 4200, notes: { roundsSeen: 0 },
    }),
    job(repoB, 4, "DASH-5", "Export the call log as CSV", "done", {
      files: ["issue.md", "spec.md", "round-1/build.md", "round-1/review-code.md"], branch: "factory/dash-5", pr: 81, outcome: "ready",
      rounds: [{ gate: "pass", "review-code": "pass", "review-ui": "pass" }], tokens: 198_000, elapsed: 2400, notes: { finished: sec(now - 20 * 60_000), runs: [run("Sign-off", now - 25 * 60_000, 5_000)] },
    }),
    job(repoB, 5, "DASH-14", "Show agent names in the live calls list", "build", {
      files: ["issue.md", "spec.md"], risk: "low", rounds: [{}], tokens: 37_000, notes: { runs: [run("Build", now - 70_000, 22_000)] },
    }),
  ];
  const cfg = (tracker, project) => ({ tracker, project, workspace: null, planeUrl: null, checks: ["pnpm typecheck", "pnpm test"], prepare: ["pnpm install"], base: "main", concurrency: 2, pauseAll: false, protectedPaths: ["infra/**", ".github/**"], roundCap: 3, checkTimeoutS: 900, branch: "factory/{key}", prFooter: null });
  const settings = (path) => ({ path, provider: "claude", model: "sonnet", effort: "medium", allow: [] });
  const active = [jobsA[0], jobsA[1], jobsA[2], jobsA[4], jobsB[0], jobsB[4]].map((j) => j.dir);
  return {
    floor: { paused: false, waitingUntil: null, waitingWhy: null, budget: 2_000_000, sandbox: "off" },
    repos: [
      { settings: settings(repoA), name: "voice-runtime", config: cfg("linear", "VR"), web: "https://github.com/example/voice-runtime", problem: null, jobs: jobsA },
      { settings: settings(repoB), name: "dashboards", config: cfg("github", null), web: "https://github.com/example/dashboards", problem: null, jobs: jobsB },
    ],
    spent: 1_284_000, active,
  };
}

// ---------- trackers ----------
const TEAMS = [
  ["BD", "Business Development"], ["DASH", "Dashboards"], ["VR", "Voice Runtime"], ["INF", "Infrastructure"], ["ML", "Model Evaluation"],
  ["SEC", "Security"], ["SUP", "Customer Support"], ["MOB", "Mobile"], ["API", "Public API"], ["DOC", "Documentation"],
  ["GRO", "Growth"], ["DES", "Design"], ["QA", "Quality Assurance"], ["PHN", "Telephony"], ["OPS", "Operations"],
].map(([key, name], i) => ({ key, name, projects: i % 3 === 0 ? [{ id: `${key}-p1`, name: `${name} Q1` }, { id: `${key}-p2`, name: `${name} Roadmap` }] : [] }));

const lab = (name, color) => ({ name, color });
const T = (team, n, title, status, priority, labels, assignees, comments, daysAgo, author = "Dev User") => ({
  source: "linear", key: `${team}-${n}`, title, status, statusType: { "In Progress": "started", "In Review": "started", Todo: "unstarted", Backlog: "backlog", Done: "completed" }[status], priority, labels, assignees, author, comments,
  updated: new Date(Date.now() - daysAgo * D).toISOString(), url: `https://linear.app/example/issue/${team}-${n}`, _team: team,
});
export const LINEAR_TICKETS = [
  T("VR", 41, "Voice runtime drops first 200ms on barge-in", "In Progress", "Urgent", [lab("bug", "#EB5757"), lab("audio", "#5E6AD2")], ["Dev User"], 6, 0.1),
  T("VR", 38, "Stream TTS audio in 20ms chunks to cut time-to-first-byte", "Todo", "High", [lab("perf", "#F2994A")], ["Priya Nair"], 2, 0.5),
  T("VR", 35, "Reconnect the realtime socket after a mobile network handoff", "In Review", "High", [lab("bug", "#EB5757"), lab("mobile", "#26B5CE")], ["Dev User"], 9, 1),
  T("VR", 29, "Replace the jitter buffer with an adaptive one", "In Progress", "Medium", [lab("audio", "#5E6AD2")], ["Marcus Lee"], 4, 3),
  T("VR", 33, "Add a hold-music fallback when the TTS provider times out", "Todo", "Medium", [lab("feature", "#4CB782")], [], 0, 2),
  T("DASH", 12, "Add a date-range filter to the call volume chart", "Done", "Medium", [lab("feature", "#4CB782")], ["Dev User"], 3, 5),
  T("DASH", 9, "Migrate the billing dashboard off the deprecated charts API", "Backlog", "High", [lab("migration", "#BB87FC"), lab("billing", "#F2C94C")], ["Ana Ruiz"], 7, 6),
  T("DASH", 7, "Dark-mode contrast on the usage table", "In Progress", "Low", [lab("design", "#BB87FC"), lab("a11y", "#4CB782")], [], 1, 8),
  T("DASH", 14, "Show agent names in the live calls list", "Todo", "No priority", [], ["Priya Nair"], 0, 1),
  T("BD", 22, "Partner API access request: Northwind Clinics", "Todo", "Medium", [lab("partner", "#F2994A")], ["Dana Whit"], 5, 2),
  T("INF", 61, "Rotate the staging database credentials", "Todo", "Urgent", [lab("security", "#EB5757"), lab("ops", "#95A2B3")], ["Marcus Lee"], 1, 0.3),
  T("SEC", 18, "Audit third-party SDKs for PII in crash reports", "Backlog", "High", [lab("security", "#EB5757"), lab("repo:sec-db", "#95A2B3")], ["Dev User"], 3, 12),
  T("VR", 44, "Webhook retries double-charge on 502", "In Progress", "Urgent", [lab("security", "#EB5757"), lab("payments", "#F2C94C")], ["Priya Nair"], 4, 0.2),
  T("VR", 45, "API keys show in plain text in the crash log", "Backlog", "Urgent", [lab("crash", "#EB5757")], ["Dev User"], 2, 2),
  T("VR", 46, "Nightly build check has failed for weeks", "Backlog", "High", [lab("infra", "#5E6AD2")], ["Dev User"], 1, 57),
  T("VR", 47, "Document the TURN server fallback order", "Backlog", "Low", [lab("docs", "#0075ca"), lab("audio", "#5E6AD2")], [], 0, 44),
  T("VR", 48, "Toast position resets after restart", "Todo", "Medium", [lab("bug", "#EB5757"), lab("ui", "#BB87FC")], ["Dev User"], 0, 0.5),
  T("SEC", 19, "Linear tokens are sent to the crash reporter", "Backlog", "High", [lab("security", "#EB5757"), lab("repo:sec-db", "#95A2B3")], ["Dev User"], 0, 4),
  T("SEC", 20, "Shared machines let any user read another user's keys", "Backlog", "High", [lab("security", "#EB5757"), lab("repo:sec-db", "#95A2B3")], ["Dev User"], 0, 14),
  T("SEC", 21, "Rotate the signing key on release", "Backlog", "High", [lab("repo:sec-db", "#95A2B3")], ["Dev User"], 0, 33),
];
export const GH_REPOS = [
  { fullName: "example/voice-runtime", description: "Realtime voice agent runtime: STT, LLM, TTS and barge-in.", private: true, pushedAt: new Date(Date.now() - 2 * H).toISOString() },
  { fullName: "example/dashboards", description: "Customer-facing analytics dashboards.", private: true, pushedAt: new Date(Date.now() - 1 * D).toISOString() },
  { fullName: "example/example-docs", description: "Public documentation site.", private: false, pushedAt: new Date(Date.now() - 6 * D).toISOString() },
];
export const GH_ISSUES = [
  { source: "github", key: "212", title: "Reconnect the realtime socket after a network handoff", status: "open", priority: null, labels: [lab("bug", "#d73a4a")], assignees: ["dev-user"], author: "dev-user", comments: 3, updated: new Date(Date.now() - 3 * H).toISOString(), url: "https://github.com/example/voice-runtime/issues/212" },
  { source: "github", key: "205", title: "Docs: document the barge-in config block", status: "open", priority: null, labels: [lab("documentation", "#0075ca")], assignees: [], author: "priya", comments: 0, updated: new Date(Date.now() - 2 * D).toISOString(), url: "https://github.com/example/voice-runtime/issues/205" },
];
export const TEAM_LIST = TEAMS;

export const PULLS = [
  { number: 214, title: "Add a hold-music fallback when TTS times out", state: "open", branch: "factory/vr-33", base: "main", author: "dev-user", bot: false, draft: true, checks: { passed: 8, failed: 0, running: 2 }, review: "required", updated: new Date(Date.now() - 20 * 60_000).toISOString(), url: "https://github.com/example/voice-runtime/pull/214", labels: [], additions: 142, deletions: 18, files: 6 },
  { number: 212, title: "Reconnect realtime socket after handoff", state: "open", branch: "factory/vr-35", base: "main", author: "dev-user", bot: false, draft: false, checks: { passed: 10, failed: 1, running: 0 }, review: "changes", updated: new Date(Date.now() - 4 * H).toISOString(), url: "https://github.com/example/voice-runtime/pull/212", labels: [], additions: 88, deletions: 31, files: 4 },
];
