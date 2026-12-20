import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { errorText, pullRequests, remoteOf, type FloorView, type PullState } from "../../shared/api";
import type { Project } from "../../shared/types";
import { allJobs } from "../factory/line";
import { projectCounts, pullSources, rowsOf, type Loaded, type PullScope, type PullSource } from "./pulls";

/** A list is asked again after this long, so badges don't go stale. */
const STALE_MS = 5 * 60_000;
/** Opening the page asks again when the list is older than this. */
const FRESH_MS = 60_000;
/** gh calls at once, so a long project list doesn't start a crowd of them. */
const AT_ONCE = 2;

export type PullQuery = { mine: boolean; state: PullState };

/** Every project's pull requests, asked through gh in the background and kept for the page and the badges. */
export function usePulls({ projects, factory, looking }: { projects: Project[]; factory: FloorView | undefined; looking: boolean }) {
  const repos = factory?.repos;
  const sources = useMemo(() => pullSources(projects, repos ?? []), [projects, repos]);
  const sourcesKey = sources.map((s) => s.key).join("|");
  const [loaded, setLoaded] = useState<Record<string, Loaded>>({});
  const [query, setQuery] = useState<PullQuery>({ mine: false, state: "open" });
  const [scope, setScope] = useState<PullScope>({ kind: "all" });
  const latest = useRef({ sources, query, loaded });
  latest.current = { sources, query, loaded };
  const queue = useRef<PullSource[]>([]);
  const running = useRef(0);

  const pump = useCallback(() => {
    while (running.current < AT_ONCE && queue.current.length) {
      const source = queue.current.shift();
      if (!source) break;
      running.current += 1;
      const asked = latest.current.query;
      setLoaded((all) => ({ ...all, [source.key]: { ...all[source.key], loading: true, at: all[source.key]?.at ?? 0 } }));
      pullRequests(source.folder, asked, remoteOf(source.machine))
        .then(
          (page) => ({ page, error: undefined }),
          (e: unknown) => ({ page: undefined, error: errorText(e) }),
        )
        .then((got) => {
          // A list asked before the query changed would show the wrong pull requests.
          if (latest.current.query !== asked) return;
          setLoaded((all) => ({ ...all, [source.key]: { ...got, loading: false, at: Date.now() } }));
        })
        .finally(() => {
          running.current -= 1;
          pump();
        });
    }
  }, []);

  const ask = useCallback(
    (olderThan: number) => {
      const now = Date.now();
      const due = latest.current.sources.filter((s) => {
        const had = latest.current.loaded[s.key];
        return !had?.loading && now - (had?.at ?? 0) > olderThan && !queue.current.includes(s);
      });
      queue.current.push(...due);
      pump();
    },
    [pump],
  );

  useEffect(() => {
    ask(STALE_MS);
    const timer = window.setInterval(() => ask(STALE_MS), STALE_MS);
    return () => window.clearInterval(timer);
  }, [ask, sourcesKey]);

  useEffect(() => {
    if (looking) ask(FRESH_MS);
  }, [ask, looking]);

  const changeQuery = useCallback(
    (next: PullQuery) => {
      queue.current = [];
      setQuery(next);
      latest.current.query = next;
      setLoaded({});
      latest.current.loaded = {};
      ask(-1);
    },
    [ask],
  );

  const jobs = useMemo(() => allJobs(factory), [factory]);
  const rows = useMemo(() => rowsOf(sources, loaded, jobs), [sources, loaded, jobs]);
  // Badges count open pull requests, whatever the page is filtering by.
  const counts = useMemo(() => (query.state === "open" && !query.mine ? projectCounts(sources, loaded) : {}), [sources, loaded, query]);
  const loading = sources.some((s) => !loaded[s.key] || loaded[s.key]?.loading);
  return { sources, loaded, rows, counts, loading, query, setQuery: changeQuery, scope, setScope, refresh: () => ask(-1) };
}

export type Pulls = ReturnType<typeof usePulls>;
