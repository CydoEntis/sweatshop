import { useCallback, useEffect, useRef, useState } from "react";
import { errorText, factoryAct, factoryFloor, type FactoryAct, type FloorView } from "../../shared/api";
import { reportError } from "../../shared/problems";
import { readSave, writeSave } from "../../shared/saves";
import type { Feat } from "../achievements/achievements";
import type { Bonus } from "../rage/score";
import { allJobs, changes, jobLabel, nextMult, shipBonuses, shippedSince, waitReason, type FloorJob } from "./line";

/** How often the floor is read: often while it's on screen, now and then for the sidebar. */
const LOOKING_MS = 2000;
const AWAY_MS = 8000;
/** A job sent back shows red this long after it lands. */
export const SENT_BACK_MS = 7000;
/** When the window last read the floor, to find jobs that shipped while it was closed. */
const SEEN_KEY = "sweatshop.factory.seen";

/** The big card in the middle of the floor when a job ships. */
export type Burst = { n: number; key: string; points: number; mult: number; clean: boolean };

type Deps = {
  /** The floor is on screen: read it often, and don't toast what's in front of the boss. */
  looking: boolean;
  award: (items: Bonus[], mult?: number) => void;
  feat: (f: Feat) => void;
  notifyFactory: (jobDir: string, title: string, body: string) => void;
  showToast: (text: string) => void;
};

/** The factory floor as the files say, and what changing on it means: toasts, points, achievements. */
export function useFactory({ looking, award, feat, notifyFactory, showToast }: Deps) {
  const [view, setView] = useState<FloorView>();
  const [error, setError] = useState<string>();
  const [burst, setBurst] = useState<Burst>();
  const [sentBack, setSentBack] = useState<Record<string, number>>({});
  const before = useRef<FloorJob[] | undefined>(undefined);
  const run = useRef({ mult: 1, at: 0 });
  const deps = useRef({ looking, award, feat, notifyFactory });
  deps.current = { looking, award, feat, notifyFactory };

  const land = useCallback((next: FloorView) => {
    const jobs = allJobs(next);
    const { looking, award, feat, notifyFactory } = deps.current;
    const old = before.current;
    before.current = jobs;
    const lastSeen = Number(readSave(SEEN_KEY) ?? 0);
    writeSave(SEEN_KEY, String(Date.now()));
    if (!old) {
      // The first read since the window opened: anything that shipped since it last looked
      // shipped on the night shift. Nothing else is news yet.
      if (lastSeen && shippedSince(jobs, lastSeen).length) feat({ type: "factory", what: "nightShift" });
      if (jobs.length && next.repos.length) void factoryAct({ do: "wake" }).catch((e: unknown) => reportError("Couldn't start the factory", e));
      return;
    }
    const c = changes(old, jobs);
    for (const { view: v } of c.shipped) {
      const now = Date.now();
      const mult = nextMult(run.current.mult, run.current.at, now);
      run.current = { mult, at: now };
      const items = shipBonuses(v);
      award(items, mult);
      setBurst((b) => ({ n: (b?.n ?? 0) + 1, key: jobLabel(v), points: items.reduce((s, i) => s + i.points, 0) * mult, mult, clean: items.length > 1 }));
      feat({ type: "factory", what: "shipped" });
    }
    if (!looking) {
      for (const { view: v, repo } of c.waiting) notifyFactory(v.dir, `${jobLabel(v)} waits on you`, `${waitReason(v)} · ${repo.name}. ${v.job?.title ?? ""}`);
      for (const { view: v, repo } of c.unread) notifyFactory(v.dir, `Couldn't read ${jobLabel(v)}`, `Paste the ticket's text to go on · ${repo.name}`);
    }
    if (c.sentBack.length) setSentBack((all) => ({ ...all, ...Object.fromEntries(c.sentBack.map((j) => [j.view.dir, Date.now()])) }));
    if (c.lineCleared) feat({ type: "factory", what: "lineClear" });
  }, []);

  const refresh = useCallback(async () => {
    try {
      const next = await factoryFloor();
      setView(next);
      setError(undefined);
      land(next);
    } catch (e) {
      setError(errorText(e));
    }
  }, [land]);

  useEffect(() => {
    void refresh();
    const timer = setInterval(() => void refresh(), looking ? LOOKING_MS : AWAY_MS);
    return () => clearInterval(timer);
  }, [looking, refresh]);

  /** Tells the service what the boss decided, then reads the floor again. */
  const act = useCallback(
    async <T = { ok: true },>(a: FactoryAct): Promise<T | undefined> => {
      try {
        const answer = await factoryAct<T>(a);
        await refresh();
        return answer;
      } catch (e) {
        showToast(errorText(e));
        return undefined;
      }
    },
    [refresh, showToast],
  );

  return { view, error, burst, sentBack, refresh, act };
}
