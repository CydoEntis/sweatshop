import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { FactoryAct, FloorView, HandedIn } from "../../shared/api";
import { SANDBOX_MODES } from "../sandbox/sandbox";
import { SandboxMenu } from "../sandbox/SandboxMenu";
import { useClickAway } from "../../shared/ui/useClickAway";
import { compactNumber, folderColor, withCommas } from "../../shared/format";
import type { Provider, SandboxMode } from "../../shared/types";
import { ErrorBody, ErrorNote } from "../../shared/ui/ErrorNote";
import { Experimental } from "../../shared/ui/Experimental";
import { ICON, Stroke } from "../../shared/ui/Icons";
import { Select } from "../../shared/ui/Select";
import { AddTickets, type AddWay } from "./AddTickets";
import { FactorySettings } from "./FactorySettings";
import { FactoryWizard } from "./FactoryWizard";
import { HandIn } from "./HandIn";
import { JobCard, ShippedRow, type CardActs } from "./JobCard";
import { JobDrawer } from "./JobDrawer";
import { allJobs, holdReason, isShipped, LANES, laneOf, shipBonuses, tally, todayStart, type FloorJob, type LaneId } from "./line";
import { LINE, type TileKey } from "./lineEdit";
import { LineStrip } from "./LineStrip";
import type { Burst } from "./useFactory";
import { useExplained, WhatNext } from "./WhatNext";

const ALL = "";
/** A lane with nothing in it shrinks to a strip this wide. */
const EMPTY_LANE = "40px";
const BURST_MS = 2800;
/** The budget meter turns copper, then red, as the day's tokens run out. */
const WARN_AT = 0.7;
const STOP_AT = 0.9;

export type FloorProps = {
  view: FloorView | undefined;
  error: string | undefined;
  onRetry: () => void;
  burst: Burst | undefined;
  sentBack: Record<string, number>;
  now: number;
  act: <T = { ok: true }>(a: FactoryAct) => Promise<T | undefined>;
  repo: string;
  onRepo: (repo: string) => void;
  openJob: string | undefined;
  onOpenJob: (dir: string | undefined) => void;
  setup: { repo?: string } | undefined;
  onSetup: (setup: { repo?: string } | undefined) => void;
  folders: string[];
  agent: Provider;
  shake: () => void;
  /** The factory's own pull requests, with their open count; red when one fails its checks. */
  pulls: { open: number; failing: boolean; onOpen: () => void };
  /** The Tickets page, showing where this repo's factory reads its tickets, to pick some. */
  onTickets: (repo: string) => void;
};

function Budget({ spent, budget }: { spent: number; budget: number | null }) {
  if (!budget) return <span className="fx-budget tiny dim">{compactNumber(spent)} tokens in the last day · no limit</span>;
  const share = Math.min(1, spent / budget);
  const tone = share >= STOP_AT ? "stop" : share >= WARN_AT ? "warn" : "";
  return (
    <span className={`fx-budget ${tone}`} title="Tokens spent by the factory in the last 24 hours">
      <span className="tiny strong">LAST 24H</span>
      <span className="fx-meter">
        <i style={{ width: `${share * 100}%` }} />
      </span>
      <span className="mono tiny">
        {compactNumber(spent)} / {compactNumber(budget)}
      </span>
    </span>
  );
}

function ShipBurst({ burst }: { burst: Burst | undefined }) {
  const [shown, setShown] = useState<Burst>();
  useEffect(() => {
    if (!burst) return;
    setShown(burst);
    const timer = setTimeout(() => setShown(undefined), BURST_MS);
    return () => clearTimeout(timer);
  }, [burst]);
  if (!shown) return null;
  return (
    <div className="fx-burst" role="status">
      <span className="tiny strong">PULL REQUEST OPEN</span>
      <strong className="disp it">Shipped {shown.key}</strong>
      <span className="fx-burst-pts disp">+{withCommas(shown.points)}</span>
      <span className="tiny dim">
        {shown.clean ? "+400 clean one-round review" : "Shipped"}
        {shown.mult > 1 && ` · ×${shown.mult} for ships in a row`}
      </span>
    </div>
  );
}

/** Before any factory: what one does, the way in, and the five stations it runs a ticket through. */
function NoFactory({ onSetup }: { onSetup: () => void }) {
  return (
    <div className="fx-hello">
      <div className="fx-hello-pitch">
        <h2 className="disp it">
          Tickets in.
          <br />
          Draft pull requests out.
        </h2>
        <p className="dim">A factory watches one repo's tickets. Hand it a batch and each ticket goes down the line on its own until it's a draft pull request. You approve risky plans, yell when it's wrong, and merge.</p>
        <div className="row gap10">
          <button type="button" className="btn-hot" onClick={onSetup}>
            <Stroke d={ICON.factory} size={15} width={2} />
            Set up a factory
          </button>
        </div>
        <span className="small faint">Two short steps: the repo, then where its tickets come from. Everything else gets a sensible default you can change later.</span>
      </div>
      <ol className="fx-hello-line" aria-label="The line">
        <li className="tiny strong dim fx-hello-label">THE LINE</li>
        {LINE.map((t) => (
          <li key={t.key} className="fx-hello-st">
            <span className="fx-tile-n mono">{t.n}</span>
            <span className="col gap2">
              <b>{t.name}</b>
              <span className="small dim">{t.does}</span>
            </span>
          </li>
        ))}
        <li className="fx-hello-out small strong">→ Draft pull request. You merge.</li>
      </ol>
    </div>
  );
}

function Lane({ id, jobs, children }: { id: LaneId; jobs: FloorJob[]; children: ReactNode }) {
  const lane = LANES.find((l) => l.id === id)!;
  const empty = jobs.length === 0;
  return (
    <section className={`fx-lane ${id}${empty ? " empty" : ""}`} aria-label={lane.name}>
      <header title={lane.does}>
        <span className="mono faint">{lane.n}</span>
        <span className="fx-lane-name">{lane.name}</span>
        {!empty && <span className="fx-lane-count">{jobs.length}</span>}
      </header>
      {!empty && <div className="fx-lane-body scrolly">{children}</div>}
    </section>
  );
}

/** Cards per lane while the floor loads, so the placeholder looks like a floor with work on it. */
const SKELETON_CARDS = [2, 1, 3, 1, 2, 0, 1];

function FloorSkeleton() {
  const columns = SKELETON_CARDS.map((n) => (n ? "minmax(150px, 1fr)" : EMPTY_LANE)).join(" ");
  return (
    <div className="fx-floor" role="status" aria-label="Reading the factory floor">
      <header className="fx-head">
        <span className="skel-bar fx-skel-title" />
        <span className="skel-bar fx-skel-tally" />
      </header>
      <div className="fx-lanes" style={{ gridTemplateColumns: columns }}>
        {LANES.map((l, i) => {
          const cards = SKELETON_CARDS[i] ?? 0;
          return (
            <section key={l.id} className={`fx-lane ${l.id}${cards ? "" : " empty"}`}>
              <header>
                <span className="mono faint">{l.n}</span>
                <span className="fx-lane-name">{l.name}</span>
              </header>
              {cards > 0 && (
                <div className="fx-lane-body">
                  {Array.from({ length: cards }, (_, c) => (
                    <span key={c} className="skel-bar skel-block fx-skel-card" />
                  ))}
                </div>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}

/** The floor couldn't be read at all: usually the background service isn't running. */
function FloorDown({ error, onRetry }: { error: string; onRetry: () => void }) {
  return (
    <div className="fx-floor fx-down" role="alert">
      <div className="fx-down-card">
        <span className="disp it fx-down-title">The factory isn't answering.</span>
        <p className="dim">Sweatshop couldn't read the floor from its background service. Jobs already on the line are saved and pick up where they were once it's back.</p>
        <div className="error-note">
          <ErrorBody text={error} />
        </div>
        <span className="row gap8">
          <button type="button" className="btn-cream" onClick={onRetry}>
            <Stroke d={ICON.retry} size={13} width={2.4} />
            Try again
          </button>
        </span>
      </div>
    </div>
  );
}

/** The floor's sandbox button: which fence every station's agent runs in, green when there is
 * one; it opens the choice of how. */
function FloorSandbox({ mode, onPick }: { mode: SandboxMode; onPick: (mode: SandboxMode) => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  useClickAway(open, box, () => setOpen(false), { escape: true });
  const picked = SANDBOX_MODES.find((m) => m.id === mode);
  const on = mode !== "off";
  const text = on ? `Stations run with: ${picked?.title ?? mode}. Click to change.` : "Stations aren't sandboxed (Codex stations still use Codex's own). Click to change.";
  return (
    <span className="fx-sandbox" ref={box}>
      <button type="button" className={`pg-btn fx-head-btn${on ? " fenced" : ""}`} title={text} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Stroke d={ICON.shield} size={13} width={2.2} />
        {on ? (picked?.short ?? "Sandbox") : "No sandbox"}
      </button>
      {open && (
        <div className="pop-menu fx-sandbox-menu" role="dialog" aria-label="Sandbox for the factory">
          <span className="tiny dim">Sandbox for every station</span>
          <SandboxMenu
            mode={mode}
            provider="claude"
            remote={false}
            onPick={(m) => {
              onPick(m);
              setOpen(false);
            }}
          />
        </div>
      )}
    </span>
  );
}

/** The factory floor: every job on the line, by station, and the controls for the whole floor. */
export function FactoryFloor(p: FloorProps) {
  const { view, now, act } = p;
  const repos = view?.repos ?? [];
  const jobs = useMemo(() => allJobs(view, p.repo || undefined), [view, p.repo]);
  const t = tally(jobs, view?.active ?? [], now);
  const held = view && holdReason(view);
  const many = !p.repo && repos.length > 1;
  const since = todayStart(new Date(now));
  const points = jobs.filter(({ view: v }) => isShipped(v) && (v.notes.finished ?? 0) * 1000 >= since).reduce((s, j) => s + shipBonuses(j.view).reduce((a, b) => a + b.points, 0), 0);
  const byLane = (id: LaneId) => jobs.filter(({ view: v }) => laneOf(v) === id).sort((a, b) => (id === "done" ? (b.view.notes.finished ?? 0) - (a.view.notes.finished ?? 0) : 0));
  const columns = LANES.map((l) => (byLane(l.id).length ? (l.id === "done" ? "minmax(150px, 0.8fr)" : l.id === "needs-human" ? "minmax(220px, 1.4fr)" : "minmax(170px, 1fr)") : EMPTY_LANE)).join(" ");
  const acts: CardActs = { open: p.onOpenJob, act: (a) => void act(a) };
  const opened = p.openJob ? allJobs(view).find((j) => j.view.dir === p.openJob) : undefined;
  // One repo answers for the floor's controls when it shows them all: the first.
  const handInRepo = p.repo || repos[0]?.settings.path || "";
  const lineName = repos.length > 1 ? repos.find((r) => r.settings.path === handInRepo)?.name : undefined;
  // The strip is one repo's line, so its counts are that repo's jobs.
  const lineJobs = p.repo ? jobs : allJobs(view, handInRepo);
  const [handIn, setHandIn] = useState<"ids" | "text">();
  const [handTo, setHandTo] = useState(handInRepo);
  const [station, setStation] = useState<TileKey>();
  const explained = useExplained();
  const add = (way: AddWay) => {
    if (way === "pick") return p.onTickets(handInRepo);
    setHandTo(handInRepo);
    setHandIn(way);
  };
  const settings = (at?: TileKey) => {
    setStation(at);
    p.onSetup({ repo: handInRepo });
  };
  const paused = view?.floor.paused ?? false;

  if (!view) return p.error ? <FloorDown error={p.error} onRetry={p.onRetry} /> : <FloorSkeleton />;
  const editing = p.setup?.repo ? repos.find((r) => r.settings.path === p.setup?.repo && r.config) : undefined;
  if (editing)
    return (
      <FactorySettings
        repo={editing}
        station={station}
        budget={view.floor.budget}
        onBudget={(tokens) => void act({ do: "budget", tokens })}
        onBack={() => {
          setStation(undefined);
          p.onSetup(undefined);
        }}
      />
    );
  if (p.setup)
    return (
      <FactoryWizard
        repos={repos}
        folders={p.folders}
        start={p.setup.repo}
        agent={p.agent}
        budget={view.floor.budget}
        onStarted={(repo) => {
          p.onSetup(undefined);
          p.onRepo(repo);
          void act({ do: "wake" });
        }}
        onClose={() => p.onSetup(undefined)}
      />
    );
  return (
    <div className="fx-floor">
      <header className="fx-head">
        <div className="row gap12 fx-head-top">
          <h1 className="disp it">Factory</h1>
          <Experimental />
          {repos.length > 0 && (
            <Select
              label="Repo"
              value={p.repo}
              options={[{ value: ALL, name: "All repos" }, ...repos.map((r) => ({ value: r.settings.path, name: r.name, extra: <i className="fx-dot" style={{ background: folderColor(r.name) }} /> }))]}
              onChange={p.onRepo}
            />
          )}
          <span className="grow" />
          {view && repos.length > 0 && <Budget spent={view.spent} budget={view.floor.budget} />}
          {repos.length > 0 && (
            <>
              <button type="button" className="pg-btn fx-head-btn" title={paused ? "Every job carries on from where it held" : "Every job holds its place and nothing spends tokens"} onClick={() => void act({ do: "pause", paused: !paused })}>
                <Stroke d={paused ? ICON.play : ICON.pause} size={13} width={2.4} />
                {paused ? "Resume" : "Pause"}
              </button>
              <FloorSandbox mode={view?.floor.sandbox ?? "off"} onPick={(mode) => void act({ do: "sandbox", mode })} />
              <button type="button" className="pg-btn fx-head-btn" title={`Factory settings${lineName ? ` for ${lineName}` : ""}: the line, agent, limits, commands, tickets and pull requests`} onClick={() => settings()}>
                <Stroke d={ICON.gear} size={13} width={2} />
                Settings
              </button>
              <button type="button" className={`pane-prs${p.pulls.failing ? " bad" : ""}`} title="The factory's pull requests" onClick={p.pulls.onOpen}>
                <Stroke d={ICON.pull} size={13} width={2.2} />
                Pull requests
                {p.pulls.open > 0 && <span className="pane-prs-n">{p.pulls.open}</span>}
              </button>
              <AddTickets onAdd={add} />
            </>
          )}
        </div>
        {repos.length > 0 && (
          <div className="row gap14 fx-tally">
            {points > 0 && <span className="fx-pts mono">{withCommas(points)} pts</span>}
            <span>
              <b>{t.shippedToday}</b> shipped today
            </span>
            <span>
              <b>{t.running}</b> running
            </span>
            {t.waiting > 0 && (
              <span className="fx-smoulder">
                <b>{t.waiting}</b> waiting on you
              </span>
            )}
            {t.stalled > 0 && (
              <span className="bad">
                <b>{t.stalled}</b> stalled
              </span>
            )}
          </div>
        )}
      </header>
      {p.error && (
        <div className="fx-stale row gap8">
          <ErrorNote className="small grow" lead="Lost touch with the factory, so this is what it last showed" text={p.error} />
          <button type="button" className="icon-btn" title="Try again" aria-label="Try reading the floor again" onClick={p.onRetry}>
            <Stroke d={ICON.retry} size={15} width={2.2} />
          </button>
        </div>
      )}
      {paused && (
        <div className="fx-paused" role="status">
          <Stroke d={ICON.pause} size={14} width={2.6} />
          <span className="grow">
            <strong>Paused.</strong> Every job holds its place; nothing spends tokens.
          </span>
          <button type="button" className="btn-line" onClick={() => void act({ do: "pause", paused: false })}>
            Resume
          </button>
        </div>
      )}
      {!paused && held && jobs.some(({ view: v }) => v.job && v.job.stage !== "done" && v.job.stage !== "needs-human") && (
        <div className="fx-paused" role="status">
          <span className="grow">
            <strong>{held}.</strong> Jobs hold their place until it clears.
          </span>
        </div>
      )}
      {repos.length > 0 && <LineStrip repo={handInRepo} repoName={lineName} counts={(lane) => lineJobs.filter(({ view: v }) => laneOf(v) === lane).length} onEdit={settings} onExplain={explained.open} />}
      {repos.length > 0 && explained.shown && <WhatNext onClose={explained.close} />}
      {repos.length === 0 && view ? (
        <NoFactory onSetup={() => p.onSetup({})} />
      ) : jobs.length === 0 ? (
        <div className="fx-empty">
          <h2 className="disp it">Line clear.</h2>
          <p className="dim small">Nothing on the line yet. Add tickets and the crew starts on them.</p>
          <AddTickets hot onAdd={add} />
        </div>
      ) : (
        <div className="fx-lanes" style={{ gridTemplateColumns: columns }}>
          {LANES.map((l) => {
            const inLane = byLane(l.id);
            return (
              <Lane key={l.id} id={l.id} jobs={inLane}>
                {inLane.map((j) =>
                  l.id === "done" ? (
                    <ShippedRow key={j.view.dir} job={j} now={now} acts={acts} />
                  ) : (
                    <JobCard key={j.view.dir} job={j} active={view?.active.includes(j.view.dir) ?? false} held={held} many={many} dense={inLane.length > 4} now={now} sentBackAt={p.sentBack[j.view.dir]} acts={acts} />
                  ),
                )}
              </Lane>
            );
          })}
        </div>
      )}
      <ShipBurst burst={p.burst} />
      {opened && <JobDrawer job={opened} act={(a) => void act(a)} onClose={() => p.onOpenJob(undefined)} shake={p.shake} />}
      {handIn && repos.length > 0 && (
        <HandIn
          repos={repos}
          repo={handTo}
          start={handIn}
          onRepo={setHandTo}
          onHandIn={(text, pasted) => act<HandedIn>({ do: "handIn", repo: handTo, text, pasted })}
          onClose={() => setHandIn(undefined)}
        />
      )}
    </div>
  );
}
