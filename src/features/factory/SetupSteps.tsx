import { useEffect, useState, type ReactNode } from "react";
import { errorText, factoryRepoWeb, gitInfo, trackerKeys, type KeyedTracker, type RepoView } from "../../shared/api";
import { compactNumber, folderName } from "../../shared/format";
import { CopyButton } from "../../shared/ui/ErrorNote";
import { ICON, Stroke } from "../../shared/ui/Icons";
import { TrackerLogo } from "../../shared/ui/TrackerLogo";
import { Switch } from "../settings/controls";
import { BUDGETS, CHECK_LIMITS, TRACKERS, type Form, type FormEdit } from "./setupForm";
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
          const where = f && !("problem" in f) && f.repo ? `${f.github ?? "No GitHub remote"} · ${f.branch ?? "no branch"}` : why;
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

function Field({ label, wide, children }: { label: string; wide?: boolean; children: ReactNode }) {
  return (
    <label className={`wz-field${wide ? " wide" : ""}`}>
      <span className="small strong">{label}</span>
      {children}
    </label>
  );
}

/** Step 2: where tickets come from, the fields that source needs, and the live check. */
export function TicketsStep({ form, set, reach, keyText, onKey, onCheck }: FormEdit & { reach: Reach; keyText: string; onKey: (key: string) => void; onCheck: () => void }) {
  const [keyed, setKeyed] = useState<KeyedTracker[]>();
  useEffect(() => {
    let live = true;
    trackerKeys()
      .then((k) => live && setKeyed(k))
      .catch(() => live && setKeyed([]));
    return () => {
      live = false;
    };
  }, [reach.state]);
  const needsKey = (form.tracker === "linear" || form.tracker === "plane") && keyed !== undefined && !keyed.includes(form.tracker);
  const input = (label: string, value: string, placeholder: string, onChange: (v: string) => void) => (
    <input className="field mono" aria-label={label} placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} onKeyDown={(e) => e.key === "Enter" && onCheck()} />
  );
  return (
    <>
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
      {form.tracker === "linear" && (
        <div className="wz-fields">
          <Field label="Team key (optional)">{input("Linear team key", form.project, "ENG", (project) => set({ project }))}</Field>
          {needsKey && <Field label="API key">{<input className="field mono" type="password" aria-label="Linear API key" placeholder="Kept in the OS keychain" value={keyText} onChange={(e) => onKey(e.target.value)} />}</Field>}
        </div>
      )}
      {form.tracker === "plane" && (
        <div className="wz-fields three">
          <Field label="Address">{input("Plane address", form.planeUrl, "https://plane.acme.dev", (planeUrl) => set({ planeUrl }))}</Field>
          <Field label="Workspace">{input("Plane workspace", form.workspace, "acme", (workspace) => set({ workspace }))}</Field>
          <Field label="Project">{input("Plane project id", form.project, "GAME", (project) => set({ project }))}</Field>
          {needsKey && (
            <Field label="API token" wide>
              <input className="field mono" type="password" aria-label="Plane API token" placeholder="Kept in the OS keychain" value={keyText} onChange={(e) => onKey(e.target.value)} />
            </Field>
          )}
        </div>
      )}
      <ReachBar reach={reach} onCheck={onCheck} />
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

/** Step 3: the setup and check commands found in the repo, to keep, switch off or add to. */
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

const trackerLine = (form: Form) => {
  if (form.tracker === "linear") return form.project.trim() ? `team ${form.project.trim()}` : "every team";
  if (form.tracker === "plane") return `${form.workspace.trim()} · project ${form.project.trim()}`;
  if (form.tracker === "files") return ".factory/tickets/";
  return folderName(form.repo);
};

/** Step 4: what's set, with a way back to each step, and the defaults it starts with. */
export function ReviewStep({ form, daily, model, onEdit }: { form: Form; daily: number | null; model: string; onEdit: (step: number) => void }) {
  const row = (label: string, value: ReactNode, sub: string | null, step: number) => (
    <div className="wz-sum">
      <span className="small dim">{label}</span>
      <span className="col minw0 grow">
        <span className="mono strong ellipsis">{value}</span>
        {sub && <span className="mono tiny dim ellipsis">{sub}</span>}
      </span>
      <button type="button" className="wz-edit" onClick={() => onEdit(step)}>
        Edit
      </button>
    </div>
  );
  const budget = BUDGETS.find((b) => b.value === (daily ?? 0))?.name ?? compactNumber(daily ?? 0);
  return (
    <>
      <StepHead title="Ready to start" sub={`Here's the factory for ${folderName(form.repo)}.`} />
      <div className="wz-safe">
        <Stroke d={ICON.shield} size={16} width={2} />
        <span>
          <b>It only opens draft pull requests.</b> You review them and you merge. Sweatshop never merges, and never touches your main branch.
        </span>
      </div>
      <div className="wz-sums">
        {row("Repo", folderName(form.repo), form.repo, 0)}
        {row("Tickets", TRACKERS.find((t) => t.value === form.tracker)?.name ?? form.tracker, trackerLine(form), 1)}
        {row("Setup, once per job", form.prepare.join(" · ") || "Nothing", null, 2)}
        {row("Checks, after every build", form.checks.join(" · ") || "None: only the reviewers judge it", null, 2)}
      </div>
      <h3 className="wz-sub">
        Defaults <span className="small dim">You can change these later in Factory settings.</span>
      </h3>
      <dl className="wz-defaults">
        <dt>Agent</dt>
        <dd className="mono">
          {form.provider === "codex" ? "Codex" : "Claude Code"} · {model}
        </dd>
        <dt>Jobs at once</dt>
        <dd className="mono">{form.concurrency}</dd>
        <dt>Daily token budget</dt>
        <dd className="mono">{budget}</dd>
        <dt>Plans</dt>
        <dd className="mono">{form.pauseAll ? "You approve every one" : "You approve the risky ones"}</dd>
        <dt>Send back before asking you</dt>
        <dd className="mono">{form.roundCap === 1 ? "once" : `${form.roundCap} times`}</dd>
        <dt>Protected folders</dt>
        <dd className="mono">{form.protectedPaths.join(", ") || "none"}</dd>
        <dt>Check time limit</dt>
        <dd className="mono">{CHECK_LIMITS.find((c) => c.value === form.checkTimeoutS)?.name ?? `${form.checkTimeoutS}s`}</dd>
        <dt>Branch names</dt>
        <dd className="mono">{form.branch}</dd>
      </dl>
    </>
  );
}
