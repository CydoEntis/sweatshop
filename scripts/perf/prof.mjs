#!/usr/bin/env node
// Perf harness. node scripts/perf/prof.mjs <scenario> [seconds]   env: BASE_URL (static server of a production build), OUT json, TICK, PROFILE
// Scenarios: idle chat300 stream stream-big bigstream typing tickets500 factory100 scrolltest theme
import { createRequire } from "node:module";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";
import * as fx from "./fixtures.mjs";
const require = createRequire(import.meta.url);
const root = join(homedir(), ".local/share/mise/installs/npm-playwright");
let chromium;
for (const v of readdirSync(root).sort().reverse()) { try { ({ chromium } = require(join(root, v, "node_modules/playwright"))); break; } catch {} }
const exe = (() => { const d = join(homedir(), ".cache/ms-playwright"); for (const n of readdirSync(d).filter((n) => /^chromium-\d+$/.test(n)).sort().reverse()) { const e = join(d, n, "chrome-linux64/chrome"); if (existsSync(e)) return e; } })();

const [scenario = "idle", secs = "20"] = process.argv.slice(2);
const URL = process.env.BASE_URL ?? "http://localhost:4173";
const now = Date.now();
const theme = process.env.THEME ?? "soot";

// ---- fixtures
const saves = fx.makeSaves(now, theme);
const floorSave = JSON.parse(saves["sweatshop.floor.v3"]);
const chat = floorSave.projects[0];
const MD_TABLE = "| Path | Lost before | Lost after | Notes |\n| --- | --- | --- | --- |\n| Web | ~200ms | 0 | drain first |\n| Phone | ~40ms | 0 | sip buffer |\n| Bridge | ~10ms | 0 | none |\n";
const MD_CODE = "```ts\nasync onSpeechStart(frame: AudioFrame) {\n  const pre = this.vad.drainRing(); // keep the lead-in\n  await this.tts.cancel();\n  this.stt.push(pre, frame);\n  for (let i = 0; i < 10; i++) { console.log(`frame ${i}`, frame.length * 2); }\n}\n```\n";
const bigReplyText = (n) => `Found it in round ${n}. \`BargeInHandler.onSpeechStart\` cancels the **TTS stream** before it flushes the buffer.\n\n${MD_TABLE}\n${MD_CODE}\n- Added a regression test\n- \`pnpm test\` passes (212 tests)\n- Left the jitter-buffer alone\n\nReading the handler again.\n\n## Result\n\nBoth paths now drain first. Merge when CI is green.`;
const mkOrder = (i) => ({ kind: "order", id: `bo${i}`, words: `Order ${i}: please look at the barge-in handler and fix the thing that drops speech.`, sent: "…", added: [], level: 0, points: 20, mult: 1, mods: { swarm: 0, max: false, mega: false, cook: false, overtime: false }, model: "opus", images: [] });
const mkReply = (i) => ({ kind: "reply", tools: [{ name: "Read", detail: "src/a.ts" }, { name: "Edit", detail: "src/b.ts" }], crew: [], done: true, shift: i, provider: "claude", id: `br${i}`, who: "Dale", title: `Shift ${i}`, startedAt: now - 1e6 + i, endedAt: now - 9e5 + i, text: bigReplyText(i), marks: [60, 120] });
if (["chat300", "stream", "stream-big", "typing", "scrolltest", "bigstream", "theme"].includes(scenario)) {
  const n = scenario === "stream" ? 20 : 150;
  const big = scenario === "bigstream";
  const msgs = [];
  for (let i = 0; i < n; i++) msgs.push(mkOrder(i), mkReply(i));
  chat.messages = msgs;
  if (big) {
    const rep = (m) => (m.kind === "reply" ? { ...m, text: m.text.repeat(5) } : m);
    chat.messages = chat.messages.map(rep).slice(-400);
    floorSave.projects = floorSave.projects.slice(0, 1);
    for (let k = 0; k < 11; k++) floorSave.projects.push({ ...JSON.parse(JSON.stringify(chat)), id: `big-${k}`, name: `bigproj${k}`, messages: chat.messages.map((m) => ({ ...m, id: `${m.id}-${k}` })) });
  }
  saves["sweatshop.floor.v3"] = JSON.stringify(floorSave);
}
const fixtures = { saves, floor: fx.makeFloor(now), teams: fx.TEAM_LIST, linearTickets: fx.LINEAR_TICKETS, ghRepos: fx.GH_REPOS, ghIssues: fx.GH_ISSUES, pulls: fx.PULLS };
if (scenario === "tickets500") {
  const src = fx.LINEAR_TICKETS; const out = [];
  const prios = ["Urgent", "High", "Medium", "Low", "No priority"]; const st = ["In Progress", "Todo", "Backlog", "In Review", "Done"];
  for (let i = 0; i < 500; i++) { const b = src[i % src.length]; out.push({ ...b, key: `VR-${1000 + i}`, title: `${b.title} (${i})`, priority: prios[i % 5], status: st[i % 5], statusType: ["started", "unstarted", "backlog", "started", "completed"][i % 5], _team: "VR" }); }
  fixtures.linearTickets = out;
}
if (scenario === "factory100") {
  const f = fixtures.floor; const repo = f.repos[0];
  const stages = ["intake", "spec", "build", "review", "approve", "needs-human", "done"];
  const base = repo.jobs[2];
  for (let i = 0; i < 100; i++) { const c = JSON.parse(JSON.stringify(base)); c.dir += `-x${i}`; c.job.id = `x${i}`; c.job.slug = `x${i}`; c.job.title = `Generated job ${i} for a long enough title to wrap`; c.job.ticket.key = `VR-${200 + i}`; c.job.stage = stages[i % 7]; repo.jobs.push(c); if (i % 3 === 0) f.active.push(c.dir); }
}

// ---- mock: patch agent_run to capture the channel
let mock = readFileSync(join(import.meta.dirname, "mock-tauri.js"), "utf8");
mock = mock.replace("agent_run: () => new Promise(() => {}),", "agent_run: ({ onEvent }) => { window.__ch = onEvent; window.__runs = (window.__runs||0)+1; return new Promise((res) => { window.__finish = res; }); },");
const hook = `
window.__commits = 0; window.__lt = []; window.__muts = 0;
window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = { supportsFiber: true, renderers: new Map(), inject(r){ this.renderers.set(1, r); return 1; }, onCommitFiberRoot(){ window.__commits++; }, onCommitFiberUnmount(){}, onPostCommitFiberRoot(){}, checkDCE(){} };
try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt.push(Math.round(e.duration)); }).observe({ entryTypes: ["longtask"] }); } catch {}
addEventListener("DOMContentLoaded", () => new MutationObserver((r) => { window.__muts += r.length; }).observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true }));
window.__ser = []; { const js = JSON.stringify; JSON.stringify = function (...a) { const t = performance.now(); const r = js.apply(this, a); const d = performance.now() - t; if (r && r.length > 50000) window.__ser.push([r.length, d]); return r; }; }
let __idx = 0;
window.__send = (event) => window[\`_\${window.__ch.id}\`]({ index: __idx++, message: { at: Date.now(), event } });
`;

const browser = await chromium.launch({ executablePath: exe, args: ["--enable-precise-memory-info"] });
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })).newPage();
const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.addInitScript(`window.__FIX__ = ${JSON.stringify(fixtures)};\n${hook}\n${mock}`);
if (process.env.IPC !== "0") await page.addInitScript(`addEventListener("DOMContentLoaded", () => { const inv = window.__TAURI_INTERNALS__.invoke; window.__TAURI_INTERNALS__.invoke = (cmd, args, ...r) => { if (cmd === "saves_write") { const t = performance.now(); const s = JSON.stringify(args); window.__ipc = (window.__ipc || []); window.__ipc.push([s.length, performance.now() - t]); } return inv(cmd, args, ...r); }; });`);
const cdp = await page.context().newCDPSession(page);
await cdp.send("Performance.enable");
const metrics = async () => Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((m) => [m.name, m.value]));
const snap = async () => ({ m: await metrics(), commits: await page.evaluate(() => window.__commits), muts: await page.evaluate(() => window.__muts), lt: await page.evaluate(() => window.__lt.slice()), nodes: await page.evaluate(() => document.getElementsByTagName("*").length) });
const PROFILE = process.env.PROFILE;
const gc = () => cdp.send("HeapProfiler.collectGarbage");

const t0 = Date.now();
await page.goto(URL, { waitUntil: "load" });
await page.waitForSelector(".side", { timeout: 30000 });
await page.waitForTimeout(2500);
const loadMs = Date.now() - t0;
const sec = async (name) => { await page.locator(".sec-btn").click(); await page.getByRole("menuitemradio", { name: new RegExp(`^${name}`) }).click(); };

const result = { scenario, secs: +secs };
if (process.env.BURN) await page.evaluate(() => document.querySelector(".app").classList.add("burning"));
async function window_(label, ms, during) {
  await gc(); const a = await snap();
  const started = Date.now();
  await during?.();
  const left = ms - (Date.now() - started); if (left > 0) await page.waitForTimeout(left);
  const b = await snap(); const dt = (Date.now() - started) / 1000;
  await gc(); const heapAfterGc = (await metrics()).JSHeapUsedSize;
  const d = (k) => b.m[k] - a.m[k];
  const lts = b.lt.slice(a.lt.length);
  result[label] = {
    seconds: +dt.toFixed(1), commitsPerSec: +((b.commits - a.commits) / dt).toFixed(1), mutationsPerSec: Math.round((b.muts - a.muts) / dt),
    scriptMsPerSec: Math.round(d("ScriptDuration") * 1000 / dt), taskMsPerSec: Math.round(d("TaskDuration") * 1000 / dt), layoutMsPerSec: Math.round(d("LayoutDuration") * 1000 / dt), styleMsPerSec: Math.round(d("RecalcStyleDuration") * 1000 / dt),
    longTasks: lts.length, longestTaskMs: lts.length ? Math.max(...lts) : 0, domNodes: b.nodes, heapMB: +(heapAfterGc / 1048576).toFixed(1),
  };
}
result.loadMs = loadMs;
result.loadLongTasks = await page.evaluate(() => window.__lt.slice());
if (scenario === "chat300") {
  await page.getByText("dashboards").first().click(); await page.waitForTimeout(400);
  const paint = () => page.evaluate(() => new Promise((r) => { const t = performance.now(); requestAnimationFrame(() => requestAnimationFrame(() => r(performance.now() - t))); }));
  const times = []; const lt0 = await page.evaluate(() => window.__lt.length);
  for (let i = 0; i < 6; i++) {
    await page.evaluate(() => { window.__t0 = performance.now(); });
    const click = page.getByText("voice-runtime").first().click({ noWaitAfter: true });
    await click;
    times.push(Math.round(await page.evaluate(() => new Promise((r) => { const f = () => requestAnimationFrame(() => requestAnimationFrame(() => r(performance.now() - window.__t0))); setTimeout(f, 0); }))));
    await page.waitForTimeout(500);
    await page.getByText("dashboards").first().click(); await page.waitForTimeout(500);
  }
  result.switchPaintMs = times; result.switchLongTasks = (await page.evaluate(() => window.__lt)).slice(lt0);
  await page.getByText("voice-runtime").first().click(); await page.waitForTimeout(800);
}
if (scenario === "scrolltest") {
  const R = {}; const q = (f, arg) => page.evaluate(f, arg);
  const st = () => q(() => { const e = document.querySelector(".convo"); return { rows: document.querySelectorAll(".convo-inner > .msg").length, top: Math.round(e.scrollTop), gap: Math.round(e.scrollHeight - e.scrollTop - e.clientHeight), btn: !!document.querySelector(".to-latest") }; });
  const pick = () => q(() => { const e = document.querySelector(".convo"); const r = e.getBoundingClientRect(); const row = [...document.querySelectorAll(".convo-inner > .msg")].find((x) => x.getBoundingClientRect().top > r.top + 20); return { t: row.textContent.slice(0, 40), y: Math.round(row.getBoundingClientRect().top - r.top) }; });
  R.open = await st();
  // continuity: park near the top of what is drawn, note the row at the top of the view, load older rows, same row must not move
  const cont = [];
  for (let k = 0; k < 4; k++) {
    await q(() => { const e = document.querySelector(".convo"); e.scrollTop = 1500; }); await page.waitForTimeout(250);
    const s0 = await st(); const p0 = await pick();
    await q(() => { const e = document.querySelector(".convo"); e.scrollTop = 1100; }); await page.waitForTimeout(250);
    const p1 = await q((t) => { const e = document.querySelector(".convo"); const r = e.getBoundingClientRect(); const row = [...document.querySelectorAll(".convo-inner > .msg")].find((x) => x.textContent.slice(0, 40) === t); return row ? Math.round(row.getBoundingClientRect().top - r.top) : null; }, p0.t);
    cont.push({ rowsBefore: s0.rows, rowsAfter: (await st()).rows, yBefore: p0.y, yAfter: p1, expectY: p0.y + 400 });
  }
  R.continuity = cont;
  for (let i = 0; i < 400 && (await st()).rows < 300; i++) { await q(() => { document.querySelector(".convo").scrollTop = 0; }); await page.waitForTimeout(60); }
  R.top = await st();
  R.btnWhenUp = (await st()).btn;
  await page.locator(".to-latest").click(); await page.waitForTimeout(8000);
  R.afterJump = await st();
  const ta = page.locator("textarea").first(); await ta.click(); await ta.fill("fix it"); await ta.press("Enter");
  await page.waitForFunction(() => window.__ch, null, { timeout: 10000 });
  await page.evaluate(() => { const send = window.__send; send({ type: "session", id: "s1" }); for (let i = 0; i < 80; i++) send({ type: "text", text: `Line ${i} of a long streaming reply with several words to wrap onto lines.\n\n` }); });
  await page.waitForTimeout(800); R.afterStream = await st();
  await q(() => { const e = document.querySelector(".convo"); e.scrollTop = e.scrollTop - 600; }); await page.waitForTimeout(200);
  await q(() => { for (let i = 0; i < 20; i++) window.__send({ type: "text", text: `more ${i}\n\n` }); }); await page.waitForTimeout(400);
  R.scrolledUpDuringStream = await st();
  await page.getByText("dashboards").first().click(); await page.waitForTimeout(400);
  await page.getByText("voice-runtime").first().click(); await page.waitForTimeout(800);
  R.reopen = await st();
  console.log(JSON.stringify({ R, errs }, null, 1));
  await browser.close(); process.exit(0);
}
if (scenario === "theme") {
  const shades = ["0a0908","0b0a09","0c0a08","0c0a09","0d0b0a","0e0c0a","0e0c0b","0f0c0a","100d0b","100e0c","110e0b","110f0d","120f0d","13100d","14100c","141110","15110e","15120f","160f0b","16120f","161310","17130f","171411","1a130d","1a140e","1a1612","1a1613","1c1511","1c1813","1c1814","1e1a16","1f1a15","221c17","221d18","221e1a","231d18","241e18","26201a","26211c","2a231d","2a241e","2a241f","332c25","3a322a","463d33","5a4e44","5a4f43","5e554b","6f665b","7a7064","857b6f","8f8578","968c7f","b3a899","d3c9bc","ede4d8","f5efe6","fff8ee","ffffff"];
  result.theme = await page.evaluate(async (shades) => {
    const root = document.documentElement; const out = [];
    for (let i = 0; i < 12; i++) {
      const light = i % 2 === 0;
      const t0 = performance.now();
      root.dataset.theme = light ? "paper" : "soot"; root.dataset.mode = light ? "light" : "dark";
      for (const hex of shades) { if (light || i < 0) root.style.setProperty(`--c-${hex}`, "#" + (parseInt(hex, 16) ^ 0xffffff).toString(16).padStart(6, "0")); else root.style.removeProperty(`--c-${hex}`); }
      const sync = performance.now() - t0;
      void document.body.offsetHeight;
      const recalc = performance.now() - t0;
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      out.push({ sync: +sync.toFixed(1), recalc: +recalc.toFixed(1), toPaint: +(performance.now() - t0).toFixed(1) });
    }
    return out;
  }, shades);
  result.nodes = await page.evaluate(() => document.getElementsByTagName("*").length);
}
const S = +secs * 1000;
if (scenario === "idle" || scenario === "chat300") {
  result.initialNodes = await page.evaluate(() => document.getElementsByTagName("*").length);
  await window_("idle", S);
} else if (scenario === "typing") {
  const ta = page.locator("textarea").first(); await ta.click();
  await window_("typing", 0, async () => { for (let i = 0; i < 300; i++) { await page.keyboard.type("lorem ipsum dolor sit "[i % 22], { delay: 8 }); } });
} else if (scenario === "tickets500") {
  await sec("Tickets"); await page.waitForTimeout(1500);
  await page.getByText("All teams").first().click().catch(() => {}); await page.waitForTimeout(1500);
  await window_("idle", S);
} else if (scenario === "factory100") {
  await sec("Factory"); await page.waitForTimeout(1500);
  await window_("idle", S);
} else if (scenario === "stream" || scenario === "stream-big" || scenario === "bigstream") {
  const ta = page.locator("textarea").first();
  await ta.click(); await ta.fill("fix the thing please"); await ta.press("Enter");
  await page.waitForFunction(() => window.__ch, null, { timeout: 10000 });
  await page.waitForTimeout(500);
  if (PROFILE) { await cdp.send("Profiler.enable"); await cdp.send("Profiler.setSamplingInterval", { interval: 500 }); await cdp.send("Profiler.start"); }
  await window_("stream", S, async () => {
    await page.evaluate(({ table, code, secs, tickMs }) => {
      const send = window.__send; const end = Date.now() + secs * 1000;
      const paras = ["Reading the handler to see what it does.\n\n", "The cancel runs before the **flush**, so `drainRing` never sees the lead-in.\n\n", table + "\n", code + "\n", "- first thing to change\n- second thing\n- third thing\n\n", "## Next\n\nI'll apply the fix now and run `pnpm test`.\n\n"];
      send({ type: "session", id: "s1" });
      for (let h = 0; h < 8; h++) send({ type: "hire", id: `h${h}`, task: `Helper task ${h}: do some real work on module ${h}` });
      let pi = 0, ci = 0, tick = 0;
      let cur = paras[0];
      const timer = setInterval(() => {
        tick++;
        if (Date.now() > end) { clearInterval(timer); send({ type: "done" }); window.__finish?.(); window.__done = true; return; }
        if (ci >= cur.length) { pi = (pi + 1) % paras.length; cur = paras[pi]; ci = 0; }
        send({ type: "text", text: cur.slice(ci, ci + 12) }); ci += 12;
        if (tick % 50 === 0) send({ type: "tool", name: "Read", detail: `src/file${tick}.ts` });
        if (tick % 4 === 0) { const h = (tick / 4) % 8; send({ type: "crewAction", id: `h${h}`, detail: `step ${tick}` }); }
        if (tick % 8 === 0) { const h = (tick / 8) % 8; send({ type: "crewStep", id: `h${h}`, callId: `c${tick}`, verb: "Edit", target: `src/m${h}.ts`, diff: ["+ a", "- b"] }); }
        if (tick % 8 === 4) { const h = ((tick - 4) / 8) % 8; send({ type: "crewStepDone", id: `h${h}`, callId: `c${tick - 4}`, output: "ok", failed: false }); }
        if (tick % 12 === 0) send({ type: "crewTokens", id: `h${(tick / 12) % 8}`, tokens: tick * 10 });
        if (tick % 60 === 0) send({ type: "usage", tokens: 500, costUsd: 0.01 });
      }, tickMs);
    }, { table: MD_TABLE, code: MD_CODE, secs: +secs, tickMs: +(process.env.TICK ?? 16) });
    await page.waitForFunction(() => window.__done, null, { timeout: (+secs + 30) * 1000 });
  });
  if (PROFILE) { const { profile } = await cdp.send("Profiler.stop"); writeFileSync(PROFILE, JSON.stringify(profile)); }
}
const ser = await page.evaluate(() => window.__ser); result.saves = { count: ser.length, kb: ser.length ? Math.round(ser[ser.length - 1][0] / 1024) : 0, avgMs: ser.length ? +(ser.reduce((s, x) => s + x[1], 0) / ser.length).toFixed(1) : 0, maxMs: ser.length ? +Math.max(...ser.map((x) => x[1])).toFixed(1) : 0 };
const ipc = await page.evaluate(() => window.__ipc ?? []); result.ipc = { count: ipc.length, totalMs: +ipc.reduce((a, x) => a + x[1], 0).toFixed(1), maxMs: +Math.max(0, ...ipc.map((x) => x[1])).toFixed(1), totalKB: Math.round(ipc.reduce((a, x) => a + x[0], 0) / 1024) };
result.serTotalMs = +ser.reduce((a, x) => a + x[1], 0).toFixed(1);
result.errors = errs.slice(0, 5);
console.log(JSON.stringify(result, null, 1));
if (process.env.OUT) writeFileSync(process.env.OUT, JSON.stringify(result, null, 1));
await browser.close();
