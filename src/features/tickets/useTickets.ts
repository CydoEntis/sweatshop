import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  errorText,
  trackerKeys,
  trackerLinearTeams,
  trackerPlaneProjects,
  trackerTickets,
  type FloorView,
  type KeyedTracker,
  type LinearTeam,
  type PlaneProject,
  type RepoView,
  type TicketSpot,
} from "../../shared/api";
import { readable, readScope } from "../accounts/connections";
import { reportError } from "../../shared/problems";
import { folderName } from "../../shared/format";
import { allJobs } from "../factory/line";
import { handInListed } from "../factory/pick";
import {
  jobsFor,
  linkedRepo,
  loadId,
  onLineIndex,
  placesFor,
  planeWorkspaces,
  samePath,
  spotFor,
  spotGroups,
  spotId,
  ticketId,
  toggleBatch,
  workspaceId,
  type Row,
  type SpotItem,
} from "./tickets";

/** Lists are asked again after this long while the page is open. */
const FRESH_MS = 60_000;

export type SourceLoad = {
  /** The spot it was loaded for, by `loadId`: a list for another spot counts as none. */
  id: string;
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
  id: "",
  rows: [],
  mine: new Set(),
  more: false,
  loading: true,
  at: 0,
};
const NONE = new Set<string>();
const NO_REPOS: RepoView[] = [];

/** One spot's open tickets, and which of them are the boss's. Files have no assignees to ask about. */
async function loadSpot(
  spot: TicketSpot,
): Promise<Omit<SourceLoad, "id" | "loading" | "at">> {
  const tag = (rows: { source: string }[]) =>
    rows.map((t) => ({ ...t, source: spot.tracker, spot })) as Row[];
  const [all, mine] = await Promise.allSettled([
    trackerTickets(spot, {}),
    spot.tracker === "files"
      ? Promise.resolve({ tickets: [], more: false })
      : trackerTickets(spot, { mine: true }),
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

/** A spot the sidebar doesn't list yet (a team before the teams are read), named for itself. */
function itemFor(spot: TicketSpot): SpotItem {
  const name =
    spot.tracker === "linear"
      ? spot.team
        ? `Team ${spot.team}`
        : "All teams"
      : spot.tracker === "plane"
        ? spot.project
        : folderName(spot.repo);
  return { id: spotId(spot), spot, name };
}

/**
 * The Tickets page, tracker first: where tickets are listed from (a repo's GitHub issues, a
 * Linear team and project, a Plane project), its open tickets, the repo they go to (the factory
 * linked to that spot by default, or the one the boss picks), and the batch picked to hand in.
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
  const repos = factory?.repos ?? NO_REPOS;
  const places = useMemo(
    () => placesFor(repos, folders, folderName),
    [repos, folders],
  );
  const [keys, setKeys] = useState<KeyedTracker[]>([]);
  const [teams, setTeams] = useState<LinearTeam[]>();
  const [teamsError, setTeamsError] = useState<string>();
  const [plane, setPlane] = useState<Record<string, PlaneProject[]>>({});
  const [picked, setPicked] = useState<TicketSpot>();
  /** The Linear project picked within each team's entry, by the entry's id. */
  const [projects, setProjects] = useState<Record<string, string>>({});
  /** The repo picked for each spot's tickets, by the spot's id. */
  const [targets, setTargets] = useState<Record<string, string>>({});
  const [loaded, setLoad] = useState<SourceLoad>();
  /** The repo pasted ids go to, when picked in the paste box instead of the page's own. */
  const [pasteTo, setPasteTo] = useState<string>();
  const [batch, setBatch] = useState<Row[]>([]);
  const [handing, setHanding] = useState(false);
  const asked = useRef("");

  const groups = useMemo(
    () => spotGroups(places, repos, { keys, teams, plane }),
    [places, repos, keys, teams, plane],
  );
  const listed = groups.flatMap((g) => g.items);
  const item = picked
    ? (listed.find((i) => i.id === spotId(picked)) ??
      (groups.find((g) => g.connect?.id === spotId(picked))?.connect ||
        itemFor(picked)))
    : listed[0];
  const base = item?.spot;
  const project = item ? projects[item.id] : undefined;
  const spot: TicketSpot | undefined =
    base?.tracker === "linear" && project ? { ...base, project } : base;
  const id = item?.id ?? "";

  /** The Linear projects to narrow by: the team's, or every team's for All teams. */
  const projectChoices = useMemo(() => {
    if (base?.tracker !== "linear") return [];
    const from = base.team
      ? (teams ?? []).filter((t) => t.key === base.team)
      : (teams ?? []);
    // A project can belong to several teams: list it once.
    const byId = new Map(from.flatMap((t) => t.projects).map((p) => [p.id, p]));
    return [...byId.values()];
  }, [base, teams]);

  // A ticket file is only a ticket in its own repo; anything else can go wherever it's picked to.
  const fixed = spot?.tracker === "files";
  const target =
    spot && (fixed ? spot.repo : (targets[id] ?? linkedRepo(spot, repos)));
  const targetPlace = places.find((p) => p.path === target);
  const repoView = targetPlace?.repo;
  /** The GitHub page of the repo whose issues these are, when a factory has read it. */
  const web =
    spot?.tracker === "github"
      ? (repos.find((r) => samePath(r.settings.path, spot.repo))?.web ?? null)
      : null;

  const loadKeys = useCallback(() => {
    trackerKeys()
      .then(setKeys)
      .catch((e: unknown) =>
        reportError("Couldn't read which tracker keys are saved", e),
      );
  }, []);
  const loadTeams = useCallback(() => {
    trackerLinearTeams().then(
      (t) => {
        setTeams(readable(t, readScope("linear").off, (x) => x.key));
        setTeamsError(undefined);
      },
      (e: unknown) => setTeamsError(errorText(e)),
    );
  }, []);

  const spotKey = spot ? loadId(spot) : "";
  // The first entry can change under the page (a factory read, a folder opened): a list loaded
  // for another spot is never shown, or handed in, under this one.
  const load = loaded?.id === spotKey ? loaded : undefined;
  const refresh = useCallback(() => {
    if (!spot) return;
    const ask = `${loadId(spot)}|${Date.now()}`;
    asked.current = ask;
    const id = loadId(spot);
    setLoad((had) => ({ ...(had?.id === id ? had : EMPTY), id, loading: true }));
    void loadSpot(spot).then((got) => {
      if (asked.current === ask)
        setLoad({ ...got, id, loading: false, at: Date.now() });
    });
    // A key just saved shows its teams too.
    if (spot.tracker === "linear") loadKeys();
  }, [spotKey, loadKeys]); // the spot changes only when its key does

  const stale =
    Boolean(spot) && Date.now() - (load?.at ?? 0) > FRESH_MS && !load?.loading;
  useEffect(() => {
    if (looking && stale) refresh();
  }, [looking, spotKey]); // a new spot asks again, and so does opening the page after a while; not every render

  // A key saved in Settings shows up as soon as the page is opened again.
  useEffect(() => {
    if (looking) loadKeys();
  }, [looking, loadKeys]);

  const linearKeyed = keys.includes("linear");
  useEffect(() => {
    if (looking && linearKeyed) loadTeams();
  }, [looking, linearKeyed, loadTeams]);

  // Each Plane workspace a factory names lists its projects once; until then, or when it
  // can't, the sidebar shows the projects the factories name.
  const workspaces = planeWorkspaces(repos);
  const workspaceKey = workspaces.map(workspaceId).join("\n");
  useEffect(() => {
    if (!looking) return;
    for (const w of workspaces) {
      if (plane[workspaceId(w)]) continue;
      trackerPlaneProjects(w.address, w.workspace).then(
        (list) => setPlane((had) => ({ ...had, [workspaceId(w)]: readable(list, readScope("plane").off, (p) => p.identifier) })),
        () => undefined,
      );
    }
  }, [looking, workspaceKey]); // read once per workspace, not on every list that comes back

  const pick = useCallback((next: TicketSpot) => {
    setPicked(next);
    setBatch([]);
    setLoad(undefined);
    setPasteTo(undefined);
  }, []);
  // A batch belongs to the spot it was picked from.
  const batchFor = useRef(spotKey);
  useEffect(() => {
    if (batchFor.current !== spotKey) setBatch([]);
    batchFor.current = spotKey;
  }, [spotKey]);
  const pickProject = useCallback(
    (next: string) => {
      setProjects((had) => ({ ...had, [id]: next }));
      setBatch([]);
      setLoad(undefined);
    },
    [id],
  );
  const pickTarget = useCallback(
    (repo: string) => setTargets((had) => ({ ...had, [id]: repo })),
    [id],
  );
  /** Opens the page on where this repo's factory reads its tickets, handing in to it. */
  const showFor = useCallback(
    (repo: string) => {
      const view = repos.find((r) => r.settings.path === repo && r.config);
      const next: TicketSpot = view
        ? spotFor(view)
        : { tracker: "github", repo };
      setTargets((had) => ({ ...had, [spotId(next)]: repo }));
      pick(next);
    },
    [repos, pick],
  );

  const jobs = useMemo(
    () => (spot ? jobsFor(spot, allJobs(factory)) : []),
    [factory, spotKey], // the spot changes only when its key does
  );
  const line = useMemo(() => onLineIndex(jobs), [jobs]);
  const rows = load?.rows ?? [];
  const mine = load?.mine ?? NONE;

  const handIn = useCallback(
    async (tickets: Row[]): Promise<HandInResult> => {
      const out: HandInResult = { ok: 0, failed: [] };
      if (!target || !repoView?.config) return out;
      const tracker = repoView.config.tracker;
      setHanding(true);
      try {
        // One at a time, in the batch's order, which is the order the floor takes them.
        for (const t of tickets) {
          try {
            const done = await handInListed(target, tracker, t, t.spot);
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
    [target, repoView, onHandedIn],
  );

  return {
    /** The factory repos, for handing in pasted ids. */
    repos: repos.filter((r) => r.config),
    /** Every repo a ticket can go to: factories first. */
    places,
    groups,
    item,
    spot,
    web,
    pick,
    showFor,
    /** Linear projects to narrow the list by, and the one picked. */
    projectChoices,
    project,
    pickProject,
    teamsError,
    /** Where these tickets go: its folder, and its factory when it has one. */
    target,
    targetPlace,
    repo: repoView,
    /** The repo is fixed by the spot: ticket files only go to their own repo. */
    fixed,
    pickTarget,
    /** The factory the paste box hands ids to: picked there, else the page's own. */
    pasteRepo: pasteTo ?? (repoView?.config ? target : undefined),
    pickPasteRepo: setPasteTo,
    load,
    rows,
    mine,
    line,
    loading: Boolean(spot) && (!load || load.loading),
    refresh,
    batch,
    toggle: (t: Row) => setBatch((b) => toggleBatch(b, t)),
    clearBatch: () => setBatch([]),
    handIn,
    handing,
  };
}

export type Tickets = ReturnType<typeof useTickets>;
