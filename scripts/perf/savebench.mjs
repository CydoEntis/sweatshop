import { createRequire } from "node:module";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";
const require = createRequire(import.meta.url);
const root = join(homedir(), ".local/share/mise/installs/npm-playwright");
let chromium;
for (const v of readdirSync(root).sort().reverse()) { try { ({ chromium } = require(join(root, v, "node_modules/playwright"))); break; } catch {} }
const d = join(homedir(), ".cache/ms-playwright");
const exe = readdirSync(d).filter((n) => /^chromium-\d+$/.test(n)).sort().reverse().map((n) => join(d, n, "chrome-linux64/chrome")).find(existsSync);
const browser = await chromium.launch({ executablePath: exe });
const page = await browser.newPage();
const r = await page.evaluate(() => {
  const text = (n) => ("Found it. `BargeInHandler.onSpeechStart` cancels the **TTS stream** before it flushes \"the\" buffer.\n\n| a | b |\n|---|---|\n| 1 | 2 |\n".repeat(n));
  const mk = (p, i) => i % 2 ? { kind: "reply", id: `r${p}-${i}`, text: text(12), tools: Array.from({ length: 6 }, (_, k) => ({ name: "Edit", detail: `src/file${k}.ts` })), crew: [], done: true, shift: i, who: "Dale", title: "t", marks: [1, 2, 3] } : { kind: "order", id: `o${p}-${i}`, words: text(1), sent: text(1), added: [], images: [] };
  const floor = (np, nm) => ({ selectedId: "p0", projects: Array.from({ length: np }, (_, p) => ({ id: `p${p}`, name: `proj${p}`, folder: "/x", messages: Array.from({ length: nm }, (_, i) => mk(p, i)) })) });
  const time = (f, n = 5) => { const t = []; for (let i = 0; i < n; i++) { const s = performance.now(); f(); t.push(performance.now() - s); } t.sort((a, b) => a - b); return +t[t.length >> 1].toFixed(1); };
  const out = {};
  for (const [np, nm] of [[1, 400], [8, 400], [8, 1600]]) {
    const f = floor(np, nm); const s = JSON.stringify(f);
    const cache = new WeakMap();
    const per = (state) => `{"selectedId":${JSON.stringify(state.selectedId)},"projects":[${state.projects.map((p) => cache.get(p) ?? (cache.set(p, JSON.stringify(p)), cache.get(p))).join(",")}]}`;
    per(f);
    const hot = { ...f, projects: f.projects.map((p, i) => (i === 0 ? { ...p, messages: [...p.messages, mk(0, 9999)] } : p)) };
    out[`${np}x${nm}`] = { mb: +(s.length / 1048576).toFixed(1), stringifyMs: time(() => JSON.stringify(f)), ipcArgMs: time(() => JSON.stringify({ name: "sweatshop.floor.v3", text: s })), cachedOneProjectChangedMs: time(() => { cache.delete(hot.projects[0]); per(hot); }), parseMs: time(() => JSON.parse(s)), sameOutput: per(f) === s };
  }
  return out;
});
console.log(JSON.stringify(r, null, 1));
await browser.close();
