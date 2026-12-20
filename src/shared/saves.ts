import { errorText, savesClear, savesLoad, savesWrite } from "./api";
import { logLine } from "./problems";

/** Saves the window kept in the webview's storage before they moved to files. */
const OLD_PREFIX = "sweatshop.";
/** Written once the old saves are copied over, so they're never copied twice. */
const MOVED = "sweatshop.moved-to-files";

/** "files" normally; "browser" when the files can't be read, so a bad read never leads to
 * old browser saves being written over newer files. */
let mode: "files" | "browser" = "files";
const mirror = new Map<string, string>();
const queued = new Map<string, string>();
const writing = new Set<string>();
const failures = new Map<string, (error: unknown) => void>();

/** Reads every save once, before the window draws. Saves are then read from memory. */
export async function openSaves(): Promise<void> {
  mirror.clear();
  try {
    const saved = await savesLoad();
    mode = "files";
    for (const [name, text] of Object.entries(saved ?? {})) mirror.set(name, text);
  } catch (error) {
    mode = "browser";
    logLine(`couldn't read the save files, so this run uses the browser's storage: ${errorText(error)}`);
    return;
  }
  if (!mirror.has(MOVED)) moveOldSaves();
}

function moveOldSaves() {
  for (let i = 0; i < localStorage.length; i++) {
    const name = localStorage.key(i);
    const text = name?.startsWith(OLD_PREFIX) ? localStorage.getItem(name) : null;
    if (name && text !== null && !mirror.has(name)) writeSave(name, text);
  }
  writeSave(MOVED, String(Date.now()));
}

export function readSave(name: string): string | null {
  return mode === "browser" ? localStorage.getItem(name) : (mirror.get(name) ?? null);
}

/** Saves now in memory; on disk as soon as the last write of it is done. Only the newest
 * text waits, so a burst of saves is one or two writes. */
export function writeSave(name: string, text: string, onFail?: (error: unknown) => void) {
  if (mode === "browser") {
    try {
      localStorage.setItem(name, text);
    } catch (error) {
      onFail?.(error);
    }
    return;
  }
  mirror.set(name, text);
  queued.set(name, text);
  if (onFail) failures.set(name, onFail);
  void flush(name);
}

async function flush(name: string) {
  if (writing.has(name)) return;
  writing.add(name);
  try {
    for (let text = queued.get(name); text !== undefined; text = queued.get(name)) {
      queued.delete(name);
      await savesWrite(name, text).catch((error: unknown) => (failures.get(name) ?? ((e: unknown) => logLine(`couldn't save ${name}: ${errorText(e)}`)))(error));
    }
  } finally {
    writing.delete(name);
  }
}

/** Resolves once every save waiting to be written is on disk. */
export async function savesSettled(): Promise<void> {
  while (writing.size) await new Promise((done) => setTimeout(done, 10));
}

/** "Start over": every save, on disk and in the old browser storage. */
export async function clearSaves(): Promise<void> {
  queued.clear();
  mirror.clear();
  await savesSettled();
  await savesClear();
  localStorage.clear();
}
