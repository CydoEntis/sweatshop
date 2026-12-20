import { Skeleton } from "../../shared/ui/Skeleton";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { useEffect, useState } from "react";
import {
  accounts,
  claudeModels,
  codexModels,
  errorText,
  factoryLine,
  factoryLineSave,
  factorySetup,
  factorySuggest,
  factoryTrackerCheck,
  trackerKeys,
  type Line,
  type LineView,
  type RepoView,
} from "../../shared/api";
import { folderName } from "../../shared/format";
import { reportError } from "../../shared/problems";
import type { Provider } from "../../shared/types";
import { Modal } from "../../shared/ui/Dialogs";
import { ICON, Stroke } from "../../shared/ui/Icons";
import { Select } from "../../shared/ui/Select";
import { Seg } from "../settings/controls";
import { LineEditor } from "./LineEditor";
import { lineProblem, sameLine } from "./lineEdit";

const TRACKERS = [
  { id: "github", name: "GitHub" },
  { id: "linear", name: "Linear" },
  { id: "plane", name: "Plane" },
  { id: "files", name: "Files" },
] as const;
type Tracker = (typeof TRACKERS)[number]["id"];

const BUDGETS = [
  { id: 500_000, name: "500k" },
  { id: 1_000_000, name: "1M" },
  { id: 2_000_000, name: "2M" },
  { id: 5_000_000, name: "5M" },
  { id: 0, name: "No limit" },
] as const;

const MAX_JOBS = 6;
const MAX_SEND_BACKS = 5;
const CHECK_LIMITS = [
  { id: 600, name: "10 min" },
  { id: 1800, name: "30 min" },
  { id: 3600, name: "1 hour" },
  { id: 7200, name: "2 hours" },
] as const;
const DEFAULT_BRANCH = "factory/{id}-{slug}";
const TABS = [
  { id: "basics", name: "Basics" },
  { id: "stations", name: "Stations" },
  { id: "rules", name: "Rules" },
] as const;
type Tab = (typeof TABS)[number]["id"];
const CHOOSE = "";

type Form = {
  repo: string;
  tracker: Tracker;
  /** Linear's team key or Plane's project identifier. */
  project: string;
  workspace: string;
  planeUrl: string;
  checks: string[];
  prepare: string[];
  base: string | null;
  concurrency: number;
  pauseAll: boolean;
  protectedPaths: string[];
  provider: Provider;
  model: string;
  roundCap: number;
  checkTimeoutS: number;
  branch: string;
  prFooter: string;
};

/** Whether the agent can read the tickets: a line that says so, and how to fix it when it can't. */
function TicketLine({ repo, tracker, provider }: { repo: string; tracker: Tracker; provider: Provider }) {
  const [state, setState] = useState<{ ok: boolean; text: string; fix?: string }>();
  const [n, setN] = useState(0);
  useEffect(() => {
    let live = true;
    setState(undefined);
    const say = (ok: boolean, text: string, fix?: string) => live && setState({ ok, text, fix });
    if (!repo) return;
    if (tracker === "files") say(true, "Tickets are files in .factory/tickets/, named by their id.");
    else if (tracker === "github")
      accounts()
        .then((a) =>
          a.github.signedIn
            ? say(true, `GitHub issues are read with your gh login${a.github.who ? ` (${a.github.who})` : ""}.`)
            : say(false, "gh isn't signed in.", "Run gh auth login on this computer, then check again."),
        )
        .catch((e: unknown) => say(false, errorText(e)));
    else
      trackerKeys()
        .then((saved) => {
          const name = tracker === "linear" ? "Linear" : "Plane";
          if (saved.includes(tracker)) return say(true, `Sweatshop reads ${name} tickets with the key saved in Settings.`);
          if (provider === "codex") return say(true, `Codex reads ${name} through its own connection. If it can't, paste the ticket's text, or add a key in Settings.`);
          return checkAgent();
        })
        .catch((e: unknown) => say(false, errorText(e)));
    function checkAgent() {
      return factoryTrackerCheck(repo, tracker)
        .then((ok) =>
          ok
            ? say(true, `The agent can read ${tracker === "linear" ? "Linear" : "Plane"} through its own connection.`)
            : say(
                false,
                `The agent can't reach ${tracker === "linear" ? "Linear" : "Plane"}.`,
                `Add the ${tracker === "linear" ? "Linear" : "Plane"} connector to Claude Code on this computer, or add a key in Settings so Sweatshop reads tickets itself. Until then, paste ticket text by hand.`,
              ),
        )
        .catch((e: unknown) => say(false, errorText(e)));
    }
    return () => {
      live = false;
    };
  }, [n, provider, repo, tracker]);
  return (
    <div className={`fx-ticket-line${state ? (state.ok ? " ok" : " off") : ""}`}>
      <span className="fx-dot" />
      <span className="col grow minw0">
        <strong>{state?.text ?? "Checking…"}</strong>
        {state?.fix && <span className="tiny dim">{state.fix}</span>}
      </span>
      <button type="button" className="icon-btn" title="Check again" aria-label="Check again" onClick={() => setN(n + 1)}>
        <Stroke d={ICON.retry} size={14} width={2.2} />
      </button>
    </div>
  );
}

/** Commands, one per line of the list, with a box to add one. */
function Commands({ label, list, placeholder, onChange }: { label: string; list: string[]; placeholder: string; onChange: (list: string[]) => void }) {
  const [adding, setAdding] = useState("");
  const add = () => {
    if (adding.trim()) onChange([...list, adding.trim()]);
    setAdding("");
  };
  return (
    <div className="fx-commands" aria-label={label}>
      {list.map((c, i) => (
        <span key={i} className="row gap6">
          <input className="field mono" value={c} aria-label={`${label} ${i + 1}`} onChange={(e) => onChange(list.map((x, k) => (k === i ? e.target.value : x)))} />
          <button type="button" className="icon-btn" aria-label={`Remove ${c}`} onClick={() => onChange(list.filter((_, k) => k !== i))}>
            <Stroke d={ICON.close} size={12} width={2.4} />
          </button>
        </span>
      ))}
      <span className="row gap6">
        <input className="field mono" placeholder={placeholder} value={adding} onChange={(e) => setAdding(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} onBlur={add} />
      </span>
    </div>
  );
}

function blankForm(repo: string, provider: Provider): Form {
  return {
    repo,
    tracker: "github",
    project: "",
    workspace: "",
    planeUrl: "",
    checks: [],
    prepare: [],
    base: null,
    concurrency: 2,
    pauseAll: false,
    protectedPaths: [],
    provider,
    model: "",
    roundCap: 2,
    checkTimeoutS: 1800,
    branch: DEFAULT_BRANCH,
    prFooter: "",
  };
}

function formOf(r: RepoView): Form {
  const c = r.config;
  return {
    repo: r.settings.path,
    tracker: (TRACKERS.find((t) => t.id === c?.tracker)?.id ?? "github") as Tracker,
    project: c?.project ?? "",
    workspace: c?.workspace ?? "",
    planeUrl: c?.planeUrl ?? "",
    checks: c?.checks ?? [],
    prepare: c?.prepare ?? [],
    base: c?.base ?? null,
    concurrency: c?.concurrency ?? 2,
    pauseAll: c?.pauseAll ?? false,
    protectedPaths: c?.protectedPaths ?? [],
    provider: r.settings.provider,
    model: r.settings.model ?? "",
    roundCap: c?.roundCap ?? 2,
    checkTimeoutS: c?.checkTimeoutS ?? 1800,
    branch: c?.branch ?? DEFAULT_BRANCH,
    prFooter: c?.prFooter ?? "",
  };
}

/** One repo, one line: where tickets come from, the checks, who works it and how much it may spend. */
export function FactorySetup({
  repos,
  start,
  folders,
  agent,
  budget,
  onSaved,
  onClose,
}: {
  repos: RepoView[];
  /** The repo to open on, when there is one. */
  start?: string;
  /** This computer's project folders, to pick from. */
  folders: string[];
  agent: Provider;
  budget: number | null;
  onSaved: (repo: string, budget: number | null) => void;
  onClose: () => void;
}) {
  const known = repos.find((r) => r.settings.path === start) ?? (start ? undefined : repos[0]);
  const [form, setForm] = useState<Form>(known ? formOf(known) : blankForm(start ?? "", agent));
  const [daily, setDaily] = useState(budget ?? 0);
  const [models, setModels] = useState<{ id: string; name: string }[]>([]);
  const [protecting, setProtecting] = useState("");
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [tab, setTab] = useState<Tab>("basics");
  const [lineView, setLineView] = useState<LineView>();
  const [line, setLine] = useState<Line>();
  const set = (patch: Partial<Form>) => setForm((f) => ({ ...f, ...patch }));
  const existing = repos.find((r) => r.settings.path === form.repo);

  useEffect(() => {
    let live = true;
    setLineView(undefined);
    setLine(undefined);
    if (!form.repo) return;
    factoryLine(form.repo)
      .then((v) => {
        if (!live) return;
        setLineView(v);
        setLine(v.line);
      })
      .catch((e: unknown) => live && setProblem(errorText(e)));
    return () => {
      live = false;
    };
  }, [form.repo]);

  useEffect(() => {
    if (!form.repo || existing) return;
    factorySuggest(form.repo)
      .then((s) => setForm((f) => (f.repo === form.repo ? { ...f, checks: s.checks, prepare: s.prepare, base: s.base } : f)))
      .catch((e: unknown) => reportError("Couldn't read the repo for its checks", e));
  }, [existing, form.repo]);
  useEffect(() => {
    let live = true;
    const load =
      form.provider === "codex"
        ? codexModels().then((m) => m.map((x) => ({ id: x.id, name: x.name })))
        : claudeModels().then((m) => m.filter((x) => !x.older).map((x) => ({ id: x.id, name: x.name })));
    load.then((m) => live && setModels(m)).catch((e: unknown) => reportError("Couldn't list the models", e));
    return () => {
      live = false;
    };
  }, [form.provider]);

  const pickRepo = async (path: string) => {
    if (path !== CHOOSE) {
      const r = repos.find((x) => x.settings.path === path);
      setForm(r ? formOf(r) : { ...blankForm(path, form.provider), tracker: form.tracker });
      return;
    }
    try {
      const folder = await openDialog({ directory: true, title: "Which repo gets a factory?" });
      if (typeof folder === "string") setForm({ ...blankForm(folder, form.provider), tracker: form.tracker });
    } catch (e) {
      reportError("Couldn't open the folder picker", e);
    }
  };
  const protect = () => {
    const p = protecting.trim();
    if (p && !form.protectedPaths.includes(p)) set({ protectedPaths: [...form.protectedPaths, p] });
    setProtecting("");
  };
  const save = async () => {
    const wrong = line && lineProblem(line);
    if (wrong) {
      setTab("stations");
      setProblem(wrong);
      return;
    }
    setSaving(true);
    setProblem(undefined);
    try {
      await factorySetup({
        repo: form.repo,
        tracker: form.tracker,
        project: form.project.trim() || null,
        workspace: form.workspace.trim() || null,
        planeUrl: form.planeUrl.trim() || null,
        checks: form.checks.filter((c) => c.trim()),
        prepare: form.prepare.filter((c) => c.trim()),
        base: form.base,
        concurrency: form.concurrency,
        pauseAll: form.pauseAll,
        protectedPaths: form.protectedPaths,
        prFooter: form.prFooter.trim() || null,
        roundCap: form.roundCap,
        checkTimeoutS: form.checkTimeoutS,
        branch: form.branch.trim() || DEFAULT_BRANCH,
        provider: form.provider,
        model: form.model || null,
        effort: existing?.settings.effort ?? null,
        allow: existing?.settings.allow ?? [],
      });
      // Only an edited line is written, so a repo nobody customised keeps no pipeline file.
      if (line && lineView && !sameLine(line, lineView.line)) await factoryLineSave(form.repo, line);
      onSaved(form.repo, daily || null);
    } catch (e) {
      setProblem(errorText(e));
      setSaving(false);
    }
  };

  const repoOptions = [...new Set([...repos.map((r) => r.settings.path), ...folders, ...(form.repo ? [form.repo] : [])])].map((p) => ({ value: p, name: folderName(p), desc: p }));
  return (
    <Modal label="Factory setup" width={840} onClose={onClose}>
      <div className="row-between">
        <span className="col gap2">
          <h2 className="modal-title disp it">Factory setup</h2>
          <span className="small dim">One repo, one line. Everything here can change later.</span>
          <div className="tabs fx-setup-tabs" role="tablist" aria-label="Setup">
            {TABS.map((t) => (
              <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className={tab === t.id ? "on" : ""} onClick={() => setTab(t.id)}>
                {t.name}
              </button>
            ))}
          </div>
        </span>
        <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}>
          <Stroke d={ICON.close} size={16} width={2.2} />
        </button>
      </div>
      <div className="fx-setup-body">
        {tab === "stations" &&
          (lineView && line ? (
            <LineEditor view={lineView} line={line} onChange={setLine} />
          ) : form.repo ? (
            <Skeleton rows={5} icon label="Reading who works each station" widths={["35%", "45%", "40%", "50%", "30%"]} />
          ) : (
            <p className="small dim">Pick a repo first.</p>
          ))}
        {tab === "rules" && (
          <div className="fx-setup-grid">
            <section>
              <h4 className="set-label">Send back before asking you</h4>
              <span className="row gap10">
                <button type="button" className="fx-step" aria-label="Fewer" disabled={form.roundCap <= 0} onClick={() => set({ roundCap: form.roundCap - 1 })}>
                  −
                </button>
                <span className="disp fx-step-n">{form.roundCap}</span>
                <button type="button" className="fx-step" aria-label="More" disabled={form.roundCap >= MAX_SEND_BACKS} onClick={() => set({ roundCap: form.roundCap + 1 })}>
                  +
                </button>
              </span>
              <span className="tiny dim">Times a failed check or review goes back to the builder before the job waits for you.</span>
            </section>
            <section>
              <h4 className="set-label">Checks may run for</h4>
              <Seg label="Checks may run for" value={form.checkTimeoutS} options={CHECK_LIMITS} wide onPick={(checkTimeoutS) => set({ checkTimeoutS })} />
              <span className="tiny dim">Longer than this and the checks count as failed.</span>
            </section>
            <section>
              <h4 className="set-label">Branch names</h4>
              <input className="field mono" aria-label="Branch names" value={form.branch} onChange={(e) => set({ branch: e.target.value })} />
              <span className="tiny dim">
                Fill-ins: <code>{"{id}"}</code> <code>{"{slug}"}</code> <code>{"{key}"}</code> <code>{"{number}"}</code> <code>{"{team}"}</code>
              </span>
            </section>
            <section>
              <h4 className="set-label">Pull request footer</h4>
              <textarea className="field fx-footer" aria-label="Pull request footer" placeholder="Closes {key}" value={form.prFooter} onChange={(e) => set({ prFooter: e.target.value })} />
              <span className="tiny dim">
                Added to every pull request. Fill-ins: <code>{"{key}"}</code> <code>{"{id}"}</code> <code>{"{url}"}</code>
              </span>
            </section>
          </div>
        )}
        <div className="fx-setup-grid" hidden={tab !== "basics"}>
          <section>
            <h4 className="set-label">Repo</h4>
            <Select label="Repo" value={form.repo} options={[...repoOptions, { value: CHOOSE, name: "Choose a folder…" }]} onChange={(p) => void pickRepo(p)} />
          </section>
          <section>
            <h4 className="set-label">Agent</h4>
            <span className="row gap8">
              <Seg
                label="Agent"
                value={form.provider}
                options={[
                  { id: "claude", name: "Claude Code" },
                  { id: "codex", name: "Codex" },
                ]}
                onPick={(provider) => set({ provider, model: "" })}
              />
              <Select label="Model" value={form.model} options={[{ value: "", name: "Default model" }, ...models.map((m) => ({ value: m.id, name: m.name }))]} onChange={(model) => set({ model })} />
            </span>
          </section>
          <section className="wide">
            <h4 className="set-label">Tickets come from</h4>
            <Seg label="Tickets come from" value={form.tracker} options={TRACKERS} wide onPick={(tracker) => set({ tracker })} />
            {form.tracker === "linear" && (
              <label className="col gap4">
                <span className="tiny dim">Team key, to list only that team's tickets (optional)</span>
                <input className="field mono" aria-label="Linear team key" placeholder="ENG" value={form.project} onChange={(e) => set({ project: e.target.value })} />
              </label>
            )}
            {form.tracker === "plane" && (
              <span className="fx-plane-place">
                <label className="col gap4 grow">
                  <span className="tiny dim">Plane address</span>
                  <input className="field mono" aria-label="Plane address" placeholder="https://plane.example.com" value={form.planeUrl} onChange={(e) => set({ planeUrl: e.target.value })} />
                </label>
                <label className="col gap4">
                  <span className="tiny dim">Workspace</span>
                  <input className="field mono" aria-label="Plane workspace" placeholder="acme" value={form.workspace} onChange={(e) => set({ workspace: e.target.value })} />
                </label>
                <label className="col gap4">
                  <span className="tiny dim">Project id</span>
                  <input className="field mono" aria-label="Plane project id" placeholder="ENG" value={form.project} onChange={(e) => set({ project: e.target.value })} />
                </label>
              </span>
            )}
            {form.repo && <TicketLine repo={form.repo} tracker={form.tracker} provider={form.provider} />}
          </section>
          <section>
            <h4 className="set-label">Check commands</h4>
            <span className="tiny dim">Run after every build, in the job's own copy of the repo.</span>
            <Commands label="Check" list={form.checks} placeholder="Add a check, like pnpm test" onChange={(checks) => set({ checks })} />
          </section>
          <section>
            <h4 className="set-label">Setup commands</h4>
            <span className="tiny dim">Run once in each job's copy before building.</span>
            <Commands label="Setup" list={form.prepare} placeholder="Add one, like pnpm install" onChange={(prepare) => set({ prepare })} />
          </section>
          <section>
            <h4 className="set-label">Jobs at once</h4>
            <span className="row gap10">
              <button type="button" className="fx-step" aria-label="Fewer" disabled={form.concurrency <= 1} onClick={() => set({ concurrency: form.concurrency - 1 })}>
                −
              </button>
              <span className="disp fx-step-n">{form.concurrency}</span>
              <button type="button" className="fx-step" aria-label="More" disabled={form.concurrency >= MAX_JOBS} onClick={() => set({ concurrency: form.concurrency + 1 })}>
                +
              </button>
              <span className="tiny dim">More jobs, more tokens.</span>
            </span>
          </section>
          <section>
            <h4 className="set-label">Wait for my OK on</h4>
            <Seg
              label="Wait for my OK on"
              value={form.pauseAll ? "all" : "risky"}
              options={[
                { id: "all", name: "Every plan" },
                { id: "risky", name: "Only risky ones" },
              ]}
              wide
              onPick={(v) => set({ pauseAll: v === "all" })}
            />
          </section>
          <section>
            <h4 className="set-label">Daily token budget</h4>
            <Seg label="Daily token budget" value={daily} options={BUDGETS} wide onPick={setDaily} />
            <span className="tiny dim">For the whole floor, over the last 24 hours. Jobs hold once it's spent.</span>
          </section>
          <section>
            <h4 className="set-label">Protected folders</h4>
            <span className="tiny dim">The crew can read these, never change them.</span>
            <div className="fx-chips">
              {form.protectedPaths.map((p) => (
                <span key={p} className="fx-chip-path mono">
                  {p}
                  <button type="button" aria-label={`Unprotect ${p}`} onClick={() => set({ protectedPaths: form.protectedPaths.filter((x) => x !== p) })}>
                    <Stroke d={ICON.close} size={11} width={2.4} />
                  </button>
                </span>
              ))}
              <input className="field mono fx-chip-add" placeholder="folder/" value={protecting} onChange={(e) => setProtecting(e.target.value)} onKeyDown={(e) => e.key === "Enter" && protect()} />
              <button type="button" className="icon-btn" aria-label="Protect it" onClick={protect}>
                <Stroke d={ICON.plus} size={14} width={2.4} />
              </button>
            </div>
          </section>
        </div>
      </div>
      {problem && <p className="small bad">{problem}</p>}
      <div className="row gap10 fx-setup-foot">
        <span className="tiny dim grow">Opens draft pull requests only. You merge.</span>
        <button type="button" className="btn-line" onClick={onClose}>
          Cancel
        </button>
        <button type="button" className="btn-hot" disabled={!form.repo || saving} onClick={() => void save()}>
          Save factory
        </button>
      </div>
    </Modal>
  );
}
