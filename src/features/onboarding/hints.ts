import { useEffect, useSyncExternalStore } from "react";
import { errorText } from "../../shared/api";
import { logLine } from "../../shared/problems";
import { readSave, writeSave } from "../../shared/saves";

/** The one-time hints, in the order they win when several could show at once. */
const HINT_IDS = ["rage", "shutUp", "crew", "skills", "menu", "bots"] as const;
export type HintId = (typeof HINT_IDS)[number];

type Saved = { seen: HintId[]; off: boolean };

/**
 * Which hint shows: at most one at a time, each only until the boss closes it, and none while
 * they're switched off or the first-run screen is up. A hint becomes possible while its place on
 * screen says it's ready (the box is focused, the crew is hired, …) and goes away again when it
 * isn't, without counting as seen.
 */
export class Hints {
  private seen: Set<HintId>;
  private off: boolean;
  private paused = false;
  private ready = new Set<HintId>();
  private showing: HintId | undefined;
  private listeners = new Set<() => void>();

  constructor(
    saved: Partial<Saved> | undefined,
    private readonly save: (saved: Saved) => void,
  ) {
    this.seen = new Set((saved?.seen ?? []).filter((id) => (HINT_IDS as readonly string[]).includes(id)));
    this.off = saved?.off ?? false;
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  current = (): HintId | undefined => this.showing;
  isOn = () => !this.off;

  setReady(id: HintId, ready: boolean) {
    if (ready === this.ready.has(id)) return;
    if (ready) this.ready.add(id);
    else this.ready.delete(id);
    this.settle();
  }

  /** The boss closed it, or did what it says: it never shows again. */
  dismiss(id: HintId) {
    if (this.seen.has(id)) return;
    this.seen.add(id);
    this.persist();
    this.settle();
  }

  setOn(on: boolean) {
    this.off = !on;
    this.persist();
    this.settle();
  }

  /** Every hint shows again, once each. */
  reset() {
    this.seen.clear();
    this.off = false;
    this.persist();
    this.settle();
  }

  setPaused(paused: boolean) {
    this.paused = paused;
    this.settle();
  }

  private persist() {
    this.save({ seen: [...this.seen], off: this.off });
  }

  private settle() {
    if (this.showing && (!this.ready.has(this.showing) || this.seen.has(this.showing))) this.showing = undefined;
    if (this.off || this.paused) this.showing = undefined;
    else if (!this.showing) this.showing = HINT_IDS.find((id) => this.ready.has(id) && !this.seen.has(id));
    for (const listener of this.listeners) listener();
  }
}

const KEY = "sweatshop.hints";

function load(): Partial<Saved> | undefined {
  try {
    const raw = readSave(KEY);
    return raw ? (JSON.parse(raw) as Partial<Saved>) : undefined;
  } catch (error) {
    // A broken save only costs the hints seen so far; they show again.
    logLine(`couldn't read the saved hints: ${errorText(error)}`);
    return undefined;
  }
}

export const hints = new Hints(load(), (saved) => writeSave(KEY, JSON.stringify(saved)));

/** Whether this hint shows now. `ready` says whether its moment has come. */
export function useHint(id: HintId, ready: boolean) {
  const showing = useSyncExternalStore(hints.subscribe, hints.current);
  useEffect(() => {
    hints.setReady(id, ready);
    return () => hints.setReady(id, false);
  }, [id, ready]);
  return { show: showing === id, dismiss: () => hints.dismiss(id) };
}

/** Whether hints are switched on, for the switch in Settings. */
export const useHintsOn = () => useSyncExternalStore(hints.subscribe, hints.isOn);
