import { useEffect, useState, type ReactNode } from "react";
import { accounts, errorText, factoryRepoWeb, gitInfo, trackerKeys, trackerLinearTeams, trackerPlaneProjects, type RepoView } from "../../shared/api";
import { compactNumber, folderName } from "../../shared/format";
import { CopyButton } from "../../shared/ui/ErrorNote";
import { ICON, Stroke } from "../../shared/ui/Icons";
import { TrackerLogo } from "../../shared/ui/TrackerLogo";
import { Switch } from "../settings/controls";
import { ConnectAccount } from "../accounts/ConnectAccount";
import { NAMES, readable, readScope, type ConnectTracker } from "../accounts/connections";
import { BUDGETS, CHECK_LIMITS, TRACKERS, type Form, type FormEdit, type Tracker } from "./setupForm";
import type { Reach } from "./ticketReach";

/** What the repo list says about a folder: its branch and GitHub repo, or why it can't be picked. */
type Facts = { repo: boolean; branch: string | null; github: string | null } | { problem: string };

const githubName = (web: string | null) => web?.replace(/^https:\/\/github\.com\//, "") ?? null;

function useFacts(paths: string[]): Record<string, Facts> {
  const [facts, setFacts] = useState<Record<string, Facts>>({});
  const key = paths.join("\n");
  useEffect(() => {
    let live = true;
    for (const path of key ? key.split("\n") : []) {
      Promise.all([gitInfo(path), factoryRepoWeb(path).catch(() => null)])
        .then(([git, web]): Facts => ({ repo: git.isRepo, branch: git.branch, github: githubName(web) }))
        .catch((e: unknown): Facts => ({ problem: errorText(e) }))
        .then((f) => live && setFacts((all) => ({ ...all, [path]: f })));
    }
    return () => {
      live = false;
    };
  }, [key]);
  return facts;
}

/** A step's big question and the line under it. */
export function StepHead({ title, sub }: { title: string; sub: ReactNode }) {
  return (
    <header className="wz-head">
      <h2 className="disp it">{title}</h2>
      <p className="dim">{sub}</p>
    </header>
  );
}

/** Step 1: this computer's folders, with the ones that can't get a factory shown but not pickable. */
export function RepoStep({ form, paths, repos, onPick, onChoose }: { form: Form; paths: string[]; repos: RepoView[]; onPick: (path: string) => void; onChoose: () => void }) {
  const facts = useFacts(paths);
  return (
    <>
      <StepHead title="Which repo?" sub="One factory per git repo. It builds in its own copies of the repo, never in your checkout." />
      <div className="wz-list" role="radiogroup" aria-label="Repo">
        {paths.length === 0 && <p className="small dim">No project folders yet. Choose one below.</p>}
        {paths.map((path) => {
          const f = facts[path];
          const has = repos.some((r) => r.settings.path === path && r.config);
          const why = has ? "Has a factory" : !f ? "Reading…" : "problem" in f ? f.problem : !f.repo ? "Not a git repo" : undefined;
          const where = !has && f && !("problem" in f) && f.repo ? `${f.github ?? "No GitHub remote"} · ${f.branch ?? "no branch"}` : why;
          const blocked = has || (f !== undefined && ("problem" in f || !f.repo));
          const on = form.repo === path;
          return (
            <button key={path} type="button" role="radio" aria-checked={on} disabled={blocked} className={`wz-repo${on ? " on" : ""}`} onClick={() => onPick(path)}>
              <span className="wz-radio" />
              <Stroke d={ICON.folder} size={15} width={1.8} />
              <span className="col minw0 grow">
                <span className="mono strong ellipsis">{folderName(path)}</span>
                <span className="mono tiny dim ellipsis">{path}</span>
              </span>
              <span className={`mono tiny ${has ? "wz-has" : "dim"}`}>{where}</span>
            </button>
          );
        })}
      </div>
      <button type="button" className="pg-btn wz-choose" onClick={onChoose}>
        <Stroke d={ICON.folder} size={13} width={2} />
        Choose another folder
      </button>
    </>
  );
}

/** The live check: what it found, or what's wrong and how to fix it. */
export function ReachBar({ reach, onCheck }: { reach: Reach; onCheck: () => void }) {
  const tone = reach.state === "ok" ? "ok" : reach.state === "checking" ? "checking" : "off";
  return (
    <div className={`wz-reach ${tone}`} role="status">
      <span className="wz-reach-dot" />
      <span className="col gap4 grow minw0">
        <span>
          <b>{reach.state === "ok" ? "Can read tickets" : reach.state === "checking" ? "Checking…" : "Can't read tickets yet"}</b>
          {reach.state !== "checking" && <span className="dim"> {reach.text}</span>}
        </span>
        {reach.state === "off" && reach.fix && <span className="small dim">{reach.fix}</span>}
        {reach.state === "off" && reach.copy && (
          <span className="wz-copy mono">
            {reach.copy}
            <CopyButton text={reach.copy} label={`Copy ${reach.copy}`} />
          </span>
        )}
      </span>
      <button type="button" className="pg-btn" disabled={reach.state === "checking"} onClick={onCheck}>
        <Stroke d={ICON.retry} size={13} width={2.2} />
        Check again
      </button>
    </div>
  );
}

type Chip = { id: string; code?: string; name: string };

/** The one-line pick under a source: which team or project it reads. */
function Chips({ label, chips, value, onPick }: { label: string; chips: Chip[]; value: string; onPick: (id: string) => void }) {
  return (
    <div className="col gap8">
      <span className="small strong">{label}</span>
      <div className="wz-chips" role="radiogroup" aria-label={label}>
        {chips.map((c) => (
          <button key={c.id} type="button" role="radio" aria-checked={value === c.id} className={`wz-chip${value === c.id ? " on" : ""}`} onClick={() => onPick(c.id)}>
            {c.code && <span className="mono tiny">{c.code}</span>}
            {c.name}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Whether the picked source's account is connected: undefined while it's being asked. */
function useConnected(tracker: Tracker, recheck: unknown): boolean | undefined {
  const [found, setFound] = useState<{ tracker: Tracker; ok: boolean }>();
  useEffect(() => {
    let live = true;
    const ask = tracker === "files" ? Promise.resolve(true) : tracker === "github" ? accounts().then((a) => a.github.signedIn === true) : trackerKeys().then((k) => k.includes(tracker));
    ask
      .catch(() => false)
      .then((ok) => live && setFound({ tracker, ok }));
    return () => {
      live = false;
    };
  }, [tracker, recheck]);
  return found?.tracker === tracker ? found.ok : undefined;
}

const planeProjects = () => {
  const { address, workspace } = readScope("plane");
  return address && workspace ? trackerPlaneProjects(address, workspace) : Promise.resolve([]);
};

/** The teams (Linear) or projects (Plane) Sweatshop may read, as chips. */
function useScopeChips(tracker: Tracker, ready: boolean): Chip[] | undefined {
  const [found, setFound] = useState<{ tracker: Tracker; chips: Chip[] }>();
  useEffect(() => {
    if (!ready || (tracker !== "linear" && tracker !== "plane")) return;
    let live = true;
    const off = readScope(tracker).off;
    const list =
      tracker === "linear"
        ? trackerLinearTeams().then((l) => readable(l, off, (t) => t.key).map((t) => ({ id: t.key, code: t.key, name: t.name })))
        : planeProjects().then((l) => readable(l, off, (p) => p.identifier).map((p) => ({ id: p.identifier, code: p.identifier, name: p.name })));
    list
      .catch((): Chip[] => [])
      .then((chips) => live && setFound({ tracker, chips }));
    return () => {
      live = false;
    };
  }, [tracker, ready]);
  return found?.tracker === tracker ? found.chips : undefined;
}

/** The sign-in a source needs and doesn't have yet, with the way to it. */
function NotConnected({ tracker, onConnect }: { tracker: ConnectTracker; onConnect: () => void }) {
  const name = NAMES[tracker];
  return (
    <div className="wz-conn">
      <span className="wz-tile-logo">
        <TrackerLogo source={tracker} size={16} />
      </span>
      <span className="col grow minw0">
        <b>{name} isn't connected yet</b>
        <span className="small dim">{tracker === "github" ? "Sign in to the GitHub CLI once and this factory can read issues." : `Connect ${name} once and this factory can read its tickets.`}</span>
      </span>
      <button type="button" className="btn-cream" onClick={onConnect}>
        Connect {name}
      </button>
    </div>
  );
}

type TicketsStepProps = FormEdit & {
  reach: Reach;
  onCheck: () => void;
  /** What leads the step and what follows it: both give way to the connect flow. */
  head?: ReactNode;
  foot?: ReactNode;
  onConnecting?: (connecting: boolean) => void;
};

/**
 * Step 2: where tickets come from. A source whose account isn't connected offers its connect
 * flow in place of the step (never a modal on a modal) and checks again on return; a connected one
 * shows what it reads and the live check. Factory settings reuses it.
 */
export function TicketsStep({ form, set, reach, onCheck, head, foot, onConnecting }: TicketsStepProps) {
  const [connecting, setConnecting] = useState<ConnectTracker>();
  const connected = useConnected(form.tracker, reach.state);
  const chips = useScopeChips(form.tracker, connected === true);
  const connect = (tracker?: ConnectTracker) => {
    setConnecting(tracker);
    onConnecting?.(Boolean(tracker));
  };
  if (connecting)
    return (
      <>
        <button type="button" className="pg-btn wz-back" onClick={() => connect(undefined)}>
          <Stroke d={ICON.left} size={13} width={2.4} />
          Back to factory setup
        </button>
        <ConnectAccount
          tracker={connecting}
          connected={false}
          onDone={() => {
            connect(undefined);
            onCheck();
          }}
        />
      </>
    );
  const plane = readScope("plane");
  const pick = (id: string) => set(form.tracker === "plane" ? { project: id, planeUrl: plane.address ?? form.planeUrl, workspace: plane.workspace ?? form.workspace } : { project: id });
  return (
    <>
      {head}
      <div className="wz-tiles" role="radiogroup" aria-label="Tickets come from">
        {TRACKERS.map((t) => (
          <button key={t.value} type="button" role="radio" aria-checked={form.tracker === t.value} className={`wz-tile${form.tracker === t.value ? " on" : ""}`} onClick={() => set({ tracker: t.value })}>
            <span className="wz-tile-logo">
              <TrackerLogo source={t.value} size={16} />
            </span>
            <b>{t.name}</b>
            <span className="small dim">{t.desc}</span>
          </button>
        ))}
      </div>
      {connected === false && form.tracker !== "files" ? (
        <NotConnected tracker={form.tracker} onConnect={() => connect(form.tracker as ConnectTracker)} />
      ) : (
        <>
          {form.tracker === "github" && (
            <p className="small dim">
              Reads open issues in <code>{folderName(form.repo)}</code> with the GitHub CLI login already on this computer.
            </p>
          )}
          {form.tracker === "files" && (
            <p className="small dim">
              Reads one Markdown file per ticket from <code>.factory/tickets/</code> in the repo, named by its id.
            </p>
          )}
          {form.tracker === "linear" && chips && <Chips label="Which team" chips={[{ id: "", code: "ALL", name: "All teams" }, ...chips]} value={form.project.trim()} onPick={pick} />}
          {form.tracker === "plane" && chips && (chips.length ? <Chips label="Which project" chips={chips} value={form.project.trim()} onPick={pick} /> : <p className="small dim">No Plane projects to read. Manage the connection in Settings.</p>)}
          <ReachBar reach={reach} onCheck={onCheck} />
        </>
      )}
      {foot}
    </>
  );
}

/** Commands, one per row with a switch: off ones stay listed to switch back on, but never run. */
export function CommandList({ label, on, off, placeholder, onChange }: { label: string; on: string[]; off: string[]; placeholder: string; onChange: (on: string[], off: string[]) => void }) {
  const [adding, setAdding] = useState("");
  const add = () => {
    const c = adding.trim();
    if (c && !on.includes(c)) onChange([...on, c], off.filter((x) => x !== c));
    setAdding("");
  };
  const rows = [...on.map((c) => ({ c, live: true })), ...off.map((c) => ({ c, live: false }))];
  return (
    <div className="wz-commands">
      {rows.map(({ c, live }) => (
        <div key={c} className={`wz-command${live ? "" : " off"}`}>
          <Switch on={live} label={`Run ${c}`} onChange={() => (live ? onChange(on.filter((x) => x !== c), [...off, c]) : onChange([...on, c], off.filter((x) => x !== c)))} />
          <span className="mono grow ellipsis">{c}</span>
          <button type="button" className="icon-btn" title="Remove it" aria-label={`Remove ${c}`} onClick={() => onChange(on.filter((x) => x !== c), off.filter((x) => x !== c))}>
            <Stroke d={ICON.close} size={12} width={2.4} />
          </button>
        </div>
      ))}
      <div className="wz-add">
        <input className="field mono grow" aria-label={`New ${label}`} placeholder={placeholder} value={adding} onChange={(e) => setAdding(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} />
        <button type="button" className="pg-btn" disabled={!adding.trim()} onClick={add}>
          <Stroke d={ICON.plus} size={12} width={2.6} />
          Add
        </button>
      </div>
    </div>
  );
}

/** The setup and check commands, to keep, switch off or add to: in Factory settings. */
export function CommandsStep({ form, set }: FormEdit) {
  return (
    <>
      <h3 className="wz-sub">
        Setup <span className="small dim">Runs once per job, in a fresh copy of the repo.</span>
      </h3>
      <CommandList label="setup command" on={form.prepare} off={form.prepareOff} placeholder="e.g. pnpm install" onChange={(prepare, prepareOff) => set({ prepare, prepareOff })} />
      <h3 className="wz-sub">
        Checks <span className="small dim">Run after every build. A failing check sends the work back.</span>
      </h3>
      <CommandList label="check" on={form.checks} off={form.checksOff} placeholder="e.g. pnpm test" onChange={(checks, checksOff) => set({ checks, checksOff })} />
    </>
  );
}

/** Under the tickets step: what the factory starts with. The commands found in the repo go in as
 * they are; this and every default is changed later in Factory settings. */
export function StartSummary({ form, daily, found }: { form: Form; daily: number | null; found: boolean }) {
  const budget = BUDGETS.find((b) => b.value === (daily ?? 0))?.name ?? compactNumber(daily ?? 0);
  const reading = "Looking in the repo…";
  return (
    <>
      <div className="wz-safe">
        <Stroke d={ICON.shield} size={16} width={2} />
        <span>
          <b>It only opens draft pull requests.</b> You review them and you merge. Sweatshop never merges, and never touches your main branch.
        </span>
      </div>
      <h3 className="wz-sub">
        It starts with <span className="small dim">Change any of it later in Factory settings.</span>
      </h3>
      <dl className="wz-defaults">
        <dt>Setup, once per job</dt>
        <dd className="mono">{found ? form.prepare.join(" · ") || "Nothing found" : reading}</dd>
        <dt>Checks, after every build</dt>
        <dd className="mono">{found ? form.checks.join(" · ") || "None found: only the reviewers judge it" : reading}</dd>
        <dt>Agent</dt>
        <dd className="mono">
          {form.provider === "codex" ? "Codex" : "Claude Code"} · {form.model || "default model"}
        </dd>
        <dt>Jobs at once</dt>
        <dd className="mono">{form.concurrency}</dd>
        <dt>Daily token budget</dt>
        <dd className="mono">{budget}</dd>
        <dt>Plans</dt>
        <dd className="mono">{form.pauseAll ? "You approve every one" : "You approve the high-risk ones"}</dd>
        <dt>Send back before asking you</dt>
        <dd className="mono">{form.roundCap === 1 ? "once" : `${form.roundCap} times`}</dd>
        <dt>Check time limit</dt>
        <dd className="mono">{CHECK_LIMITS.find((c) => c.value === form.checkTimeoutS)?.name ?? `${form.checkTimeoutS}s`}</dd>
        <dt>Branch names</dt>
        <dd className="mono">{form.branch}</dd>
      </dl>
    </>
  );
}
