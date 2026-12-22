import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  errorText,
  factoryTickets,
  trackerKeys,
  type FloorView,
  type KeyedTracker,
  type TicketSource,
} from "../../shared/api";
import { reportError } from "../../shared/problems";
import { folderName } from "../../shared/format";
import { allJobs } from "../factory/line";
import { handInListed } from "../factory/pick";
import {
  onLineIndex,
  placesFor,
  sourcesFor,
  ticketId,
  toggleBatch,
  type Row,
} from "./tickets";

/** Lists are asked again after this long while the page is open. */
const FRESH_MS = 60_000;

export type SourceLoad = {
  rows: Row[];
  mine: Set<string>;
  more: boolean;
  error?: string;
  mineError?: string;
  loading: boolean;
  at: number;
};
export type HandInResult = {
  ok: number;
  failed: { key: string; error: string }[];
};

const EMPTY: SourceLoad = {
  rows: [],
  mine: new Set(),
  more: false,
  loading: true,
  at: 0,
};
const NONE = new Set<string>();

/** One tracker's open tickets, and which of them are the boss's. Files have no assignees to ask about. */
async function loadSource(
  repo: string,
  source: TicketSource,
): Promise<Omit<SourceLoad, "loading" | "at">> {
  const tag = (rows: { source: string }[]) =>
    rows.map((t) => ({ ...t, source })) as Row[];
  const [all, mine] = await Promise.allSettled([
    factoryTickets(repo, {}, source),
    source === "files"
      ? Promise.resolve({ tickets: [], more: false })
      : factoryTickets(repo, { mine: true }, source),
  ]);
  if (all.status === "rejected")
    return {
      rows: [],
      mine: new Set(),
      more: false,
      error: errorText(all.reason),
    };
  return {
    rows: tag(all.value.tickets),
    more: all.value.more,
    mine: new Set(
      mine.status === "fulfilled" ? tag(mine.value.tickets).map(ticketId) : [],
    ),
    mineError: mine.status === "rejected" ? errorText(mine.reason) : undefined,
  };
}

/**
 * One repo's tickets from the tracker picked for it (its factory's by default, else GitHub), and,
 * for a repo with a factory, the batch picked to hand in.
 */
export function useTickets({
  factory,
  folders,
  looking,
  onHandedIn,
}: {
  factory: FloorView | undefined;
  folders: string[];
  looking: boolean;
  onHandedIn: () => void;
}) {
  const repos = factory?.repos;
  const places = useMemo(
    () => placesFor(repos ?? [], folders, folderName),
    [repos, folders],
  );
  const [path, setPath] = useState("");
  const [keys, setKeys] = useState<KeyedTracker[]>([]);
  const [chosen, setChosen] = useState<Record<string, TicketSource>>({});
  const place = places.find((p) => p.path === path) ?? places[0];
  const repoView = place?.repo;
  const repoPath = place?.path ?? "";
  const sources = useMemo(() => sourcesFor(place, keys), [place, keys]);
  const picked = chosen[repoPath];
  const source = picked && sources.includes(picked) ? picked : sources[0];
  const [load, setLoad] = useState<SourceLoad>();
  const [batch, setBatch] = useState<Row[]>([]);
  const [handing, setHanding] = useState(false);
  const asked = useRef("");

  const refresh = useCallback(() => {
    if (!repoPath || !source) return;
    const ask = `${repoPath}|${source}|${Date.now()}`;
    asked.current = ask;
    setLoad((had) => ({ ...(had ?? EMPTY), loading: true }));
    void loadSource(repoPath, source).then((got) => {
      if (asked.current === ask)
        setLoad({ ...got, loading: false, at: Date.now() });
    });
  }, [repoPath, source]);

  const sourceKey = `${repoPath}|${source ?? ""}`;
  const stale =
    Boolean(source) &&
    Date.now() - (load?.at ?? 0) > FRESH_MS &&
    !load?.loading;
  useEffect(() => {
    if (looking && stale) refresh();
  }, [looking, sourceKey]); // a new repo or tracker asks again, and so does opening the page after a while; not every render

  // A Linear key saved in Settings shows up as soon as the page is opened again.
  useEffect(() => {
    if (!looking) return;
    trackerKeys()
      .then(setKeys)
      .catch((e: unknown) =>
        reportError("Couldn't read which tracker keys are saved", e),
      );
  }, [looking]);

  const pick = useCallback((next: string) => {
    setPath(next);
    setBatch([]);
    setLoad(undefined);
  }, []);
  const pickSource = useCallback(
    (next: TicketSource) => {
      setChosen((c) => ({ ...c, [repoPath]: next }));
      setLoad(undefined);
    },
    [repoPath],
  );

  const jobs = useMemo(() => allJobs(factory, repoPath), [factory, repoPath]);
  const line = useMemo(() => onLineIndex(jobs), [jobs]);
  const rows = load?.rows ?? [];
  const mine = load?.mine ?? NONE;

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
            const bad = done.jobs.find(
              (j): j is { error: string } => "error" in j,
            );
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
    /** The factory repos, for handing in pasted ids. */
    repos: repos?.filter((r) => r.config) ?? [],
    places,
    place,
    repo: repoView,
    pick,
    /** Opens the page on where this repo's factory reads its tickets. */
    showFor: pick,
    sources,
    source,
    pickSource,
    load,
    rows,
    mine,
    line,
    loading: Boolean(source) && (!load || load.loading),
    refresh,
    batch,
    toggle: (t: Row) => setBatch((b) => toggleBatch(b, t)),
    clearBatch: () => setBatch([]),
    handIn,
    handing,
  };
}

export type Tickets = ReturnType<typeof useTickets>;
