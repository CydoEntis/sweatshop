import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { errorText, factoryTickets, trackerKeys, type FloorView, type KeyedTracker, type TicketSource } from "../../shared/api";
import { allJobs } from "../factory/line";
import { handInListed } from "../factory/pick";
import { onLineIndex, sourcesFor, ticketId, toggleBatch, type Row } from "./tickets";

/** Lists are asked again after this long while the page is open. */
const FRESH_MS = 60_000;

export type SourceLoad = { rows: Row[]; mine: Set<string>; more: boolean; error?: string; mineError?: string; loading: boolean; at: number };
export type HandInResult = { ok: number; failed: { key: string; error: string }[] };

const EMPTY: SourceLoad = { rows: [], mine: new Set(), more: false, loading: true, at: 0 };

/** One tracker's open tickets, and which of them are the boss's. Files have no assignees to ask about. */
async function loadSource(repo: string, source: TicketSource): Promise<Omit<SourceLoad, "loading" | "at">> {
  const tag = (rows: { source: string }[]) => rows.map((t) => ({ ...t, source })) as Row[];
  const [all, mine] = await Promise.allSettled([factoryTickets(repo, {}, source), source === "files" ? Promise.resolve({ tickets: [], more: false }) : factoryTickets(repo, { mine: true }, source)]);
  if (all.status === "rejected") return { rows: [], mine: new Set(), more: false, error: errorText(all.reason) };
  return {
    rows: tag(all.value.tickets),
    more: all.value.more,
    mine: new Set(mine.status === "fulfilled" ? tag(mine.value.tickets).map(ticketId) : []),
    mineError: mine.status === "rejected" ? errorText(mine.reason) : undefined,
  };
}

/** The tickets of the repo they'd go into, from every tracker it can read, and the batch picked to hand in. */
export function useTickets({ factory, looking, onHandedIn }: { factory: FloorView | undefined; looking: boolean; onHandedIn: () => void }) {
  const repos = factory?.repos;
  const [repo, setRepo] = useState("");
  const repoView = repos?.find((r) => r.settings.path === repo) ?? repos?.[0];
  const repoPath = repoView?.settings.path ?? "";
  const [keys, setKeys] = useState<KeyedTracker[]>([]);
  const sources = useMemo(() => sourcesFor(repoView, keys), [repoView, keys]);
  const [loaded, setLoaded] = useState<Partial<Record<TicketSource, SourceLoad>>>({});
  const [batch, setBatch] = useState<Row[]>([]);
  const [handing, setHanding] = useState(false);
  const asked = useRef("");

  const loadKeys = useCallback(() => {
    trackerKeys().then(setKeys, () => setKeys([]));
  }, []);

  const refresh = useCallback(() => {
    if (!repoPath) return;
    const ask = `${repoPath}|${Date.now()}`;
    asked.current = ask;
    setLoaded((had) => Object.fromEntries(sources.map((s) => [s, { ...(had[s] ?? EMPTY), loading: true }])));
    for (const source of sources) {
      void loadSource(repoPath, source).then((got) => {
        if (asked.current !== ask) return;
        setLoaded((had) => ({ ...had, [source]: { ...got, loading: false, at: Date.now() } }));
      });
    }
  }, [repoPath, sources]);

  useEffect(() => {
    if (looking) loadKeys();
  }, [looking, loadKeys]);

  const sourcesKey = `${repoPath}|${sources.join(",")}`;
  const stale = sources.some((s) => Date.now() - (loaded[s]?.at ?? 0) > FRESH_MS && !loaded[s]?.loading);
  useEffect(() => {
    if (looking && stale) refresh();
  }, [looking, sourcesKey]); // a new repo or tracker asks again, and so does opening the page after a while; not every render

  const pickRepo = useCallback((path: string) => {
    setRepo(path);
    setBatch([]);
    setLoaded({});
  }, []);

  const jobs = useMemo(() => allJobs(factory, repoPath), [factory, repoPath]);
  const line = useMemo(() => onLineIndex(jobs), [jobs]);
  const rows = useMemo(() => sources.flatMap((s) => loaded[s]?.rows ?? []), [sources, loaded]);
  const mine = useMemo(() => new Set(sources.flatMap((s) => [...(loaded[s]?.mine ?? [])])), [sources, loaded]);

  const handIn = useCallback(
    async (tickets: Row[]): Promise<HandInResult> => {
      const tracker = repoView?.config?.tracker ?? "github";
      const out: HandInResult = { ok: 0, failed: [] };
      setHanding(true);
      try {
        // One at a time, in the batch's order, which is the order the floor takes them.
        for (const t of tickets) {
          try {
            const done = await handInListed(repoPath, tracker, t);
            const bad = done.jobs.find((j): j is { error: string } => "error" in j);
            if (bad) out.failed.push({ key: t.key, error: bad.error });
            else out.ok += 1;
          } catch (e) {
            out.failed.push({ key: t.key, error: errorText(e) });
          }
        }
      } finally {
        setHanding(false);
        onHandedIn();
      }
      const failedIds = new Set(out.failed.map((f) => f.key));
      setBatch((b) => b.filter((t) => failedIds.has(t.key)));
      return out;
    },
    [repoPath, repoView, onHandedIn],
  );

  return {
    repos: repos ?? [],
    repo: repoView,
    pickRepo,
    sources,
    loaded,
    rows,
    mine,
    line,
    loading: sources.some((s) => !loaded[s] || loaded[s]?.loading),
    refresh,
    reloadKeys: loadKeys,
    batch,
    toggle: (t: Row) => setBatch((b) => toggleBatch(b, t)),
    clearBatch: () => setBatch([]),
    handIn,
    handing,
  };
}

export type Tickets = ReturnType<typeof useTickets>;
