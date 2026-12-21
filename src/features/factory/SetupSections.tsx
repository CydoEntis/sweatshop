import { useEffect, useState } from "react";
import { accounts, errorText, factoryTrackerCheck, trackerKeys } from "../../shared/api";
import type { Provider } from "../../shared/types";
import { ICON, Stroke } from "../../shared/ui/Icons";
import { Select, type SelectOption } from "../../shared/ui/Select";
import { TrackerLogo } from "../../shared/ui/TrackerLogo";
import { Label, Row, Switch } from "../settings/controls";
import { BUDGETS, CHECK_LIMITS, CHOOSE, MAX_JOBS, MAX_SEND_BACKS, TRACKERS, type FormEdit, type Tracker } from "./setupForm";

const AGENTS: SelectOption<Provider>[] = [
  { value: "claude", name: "Claude Code" },
  { value: "codex", name: "Codex" },
];
const counted = (from: number, to: number, word: (n: number) => string) => Array.from({ length: to - from + 1 }, (_, i) => ({ value: from + i, name: word(from + i) }));
const JOBS = counted(1, MAX_JOBS, (n) => (n === 1 ? "1 job" : `${n} jobs`));
const SEND_BACKS = counted(0, MAX_SEND_BACKS, (n) => (n === 0 ? "Never: ask me" : n === 1 ? "Once" : `${n} times`));

export function RepoSection({ form, set, repoOptions, models, onRepo }: FormEdit & { repoOptions: SelectOption<string>[]; models: { id: string; name: string }[]; onRepo: (path: string) => void }) {
  return (
    <>
      <Row title="Repo" desc={form.repo || "The folder of a git repo. Each job works in its own copy of it."}>
        <Select label="Repo" value={form.repo} options={[...repoOptions, { value: CHOOSE, name: form.repo ? "Another folder…" : "Choose a folder…" }]} onChange={onRepo} />
      </Row>
      <Row title="Agent" desc="Works every station: reads the ticket, plans, builds and reviews.">
        <Select label="Agent" value={form.provider} options={AGENTS} onChange={(provider) => set({ provider, model: "" })} />
      </Row>
      <Row title="Model" desc="The agent's default unless you pick one.">
        <Select label="Model" value={form.model} options={[{ value: "", name: "Default model" }, ...models.map((m) => ({ value: m.id, name: m.name }))]} onChange={(model) => set({ model })} />
      </Row>
    </>
  );
}

export function TicketsSection({ form, set }: FormEdit) {
  return (
    <>
      <Row title="Tickets come from" desc={TRACKERS.find((t) => t.value === form.tracker)?.desc}>
        <span className="row gap8">
          <TrackerLogo source={form.tracker} size={16} />
          <Select label="Tickets come from" value={form.tracker} options={[...TRACKERS]} onChange={(tracker) => set({ tracker })} />
        </span>
      </Row>
      {form.tracker === "linear" && (
        <Row title="Team key" desc="Only list this team's tickets. Leave it empty for every team.">
          <input className="field mono fx-setup-input" aria-label="Linear team key" placeholder="ENG" value={form.project} onChange={(e) => set({ project: e.target.value })} />
        </Row>
      )}
      {form.tracker === "plane" && (
        <>
          <Row title="Plane address" desc="Where your Plane runs.">
            <input className="field mono fx-setup-input" aria-label="Plane address" placeholder="https://plane.example.com" value={form.planeUrl} onChange={(e) => set({ planeUrl: e.target.value })} />
          </Row>
          <Row title="Workspace" desc="The part of the address after the host.">
            <input className="field mono fx-setup-input" aria-label="Plane workspace" placeholder="acme" value={form.workspace} onChange={(e) => set({ workspace: e.target.value })} />
          </Row>
          <Row title="Project" desc="The project's identifier, like the ENG in ENG-12.">
            <input className="field mono fx-setup-input" aria-label="Plane project id" placeholder="ENG" value={form.project} onChange={(e) => set({ project: e.target.value })} />
          </Row>
        </>
      )}
      <Label>Can the tickets be read?</Label>
      <TicketReach repo={form.repo} tracker={form.tracker} provider={form.provider} />
    </>
  );
}

type Reach = { ok: boolean; text: string; fix?: string };

/** Whether the factory can read the tickets, and how to fix it when it can't. */
function TicketReach({ repo, tracker, provider }: { repo: string; tracker: Tracker; provider: Provider }) {
  const [state, setState] = useState<Reach>();
  const [tries, setTries] = useState(0);
  useEffect(() => {
    let live = true;
    setState(undefined);
    reach(repo, tracker, provider)
      .catch((e: unknown): Reach => ({ ok: false, text: errorText(e) }))
      .then((r) => live && setState(r));
    return () => {
      live = false;
    };
  }, [tries, provider, repo, tracker]);
  return (
    <div className={`set-row fx-reach${state ? (state.ok ? " ok" : " off") : ""}`}>
      <span className="dot" />
      <span className="col gap2 grow minw0">
        <span className="strong">{state?.text ?? "Checking…"}</span>
        {state?.fix && <span className="small dim">{state.fix}</span>}
      </span>
      <button type="button" className="icon-btn" title="Check again" aria-label="Check again" onClick={() => setTries(tries + 1)}>
        <Stroke d={ICON.retry} size={14} width={2.2} />
      </button>
    </div>
  );
}

async function reach(repo: string, tracker: Tracker, provider: Provider): Promise<Reach> {
  if (tracker === "files") return { ok: true, text: "Tickets are files in .factory/tickets/, named by their id." };
  if (tracker === "github") {
    const a = await accounts();
    return a.github.signedIn
      ? { ok: true, text: `Issues are read with your gh login${a.github.who ? ` (${a.github.who})` : ""}.` }
      : { ok: false, text: "The GitHub CLI isn't signed in.", fix: "Run gh auth login on this computer, then check again." };
  }
  const name = tracker === "linear" ? "Linear" : "Plane";
  if ((await trackerKeys()).includes(tracker)) return { ok: true, text: `Read with the ${name} key saved in Settings.` };
  if (provider === "codex") return { ok: true, text: `Codex reads ${name} through its own connection.`, fix: "If it can't, paste the ticket's text, or add a key in Settings → Machines & accounts." };
  return (await factoryTrackerCheck(repo, tracker))
    ? { ok: true, text: `The agent reads ${name} through its own connection.` }
    : {
        ok: false,
        text: `Nothing here can read ${name} yet.`,
        fix: `Add a ${name} key in Settings → Machines & accounts, or the ${name} connector to Claude Code. Until then, paste ticket text by hand.`,
      };
}

export function ChecksSection({ form, set }: FormEdit) {
  return (
    <>
      <Label>Before building</Label>
      <Commands label="Setup command" list={form.prepare} empty="Nothing runs first." placeholder="Add one, like pnpm install" onChange={(prepare) => set({ prepare })} />
      <Label>After every build</Label>
      <Commands label="Check" list={form.checks} empty="No checks: only the reviewers judge the change." placeholder="Add one, like pnpm test" onChange={(checks) => set({ checks })} />
      <Label>Time limit</Label>
      <Row title="Checks may run for" desc="Longer than this and they count as failed.">
        <Select label="Checks may run for" value={form.checkTimeoutS} options={CHECK_LIMITS} onChange={(checkTimeoutS) => set({ checkTimeoutS })} />
      </Row>
    </>
  );
}

/** Commands run in order in the job's own copy of the repo, one per row, with a row to add one. */
function Commands({ label, list, empty, placeholder, onChange }: { label: string; list: string[]; empty: string; placeholder: string; onChange: (list: string[]) => void }) {
  const [adding, setAdding] = useState("");
  const add = () => {
    if (adding.trim()) onChange([...list, adding.trim()]);
    setAdding("");
  };
  return (
    <div className="fx-commands">
      {list.length === 0 && <span className="small dim fx-commands-empty">{empty}</span>}
      {list.map((c, i) => (
        <div key={i} className="set-row fx-command">
          <span className="mono small dim2">{i + 1}</span>
          <input className="field mono grow" value={c} aria-label={`${label} ${i + 1}`} onChange={(e) => onChange(list.map((x, k) => (k === i ? e.target.value : x)))} />
          <button type="button" className="icon-btn" title="Remove it" aria-label={`Remove ${c}`} onClick={() => onChange(list.filter((_, k) => k !== i))}>
            <Stroke d={ICON.close} size={12} width={2.4} />
          </button>
        </div>
      ))}
      <div className="row gap8 fx-command-add">
        <input
          className="field mono grow"
          aria-label={`New ${label.toLowerCase()}`}
          placeholder={placeholder}
          value={adding}
          onChange={(e) => setAdding(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && add()}
        />
        <button type="button" className="btn-line" disabled={!adding.trim()} onClick={add}>
          Add
        </button>
      </div>
    </div>
  );
}

export function LimitsSection({ form, set, daily, onDaily }: FormEdit & { daily: number; onDaily: (n: number) => void }) {
  return (
    <>
      <Row title="Jobs at once" desc="More jobs finish sooner and burn tokens faster.">
        <Select label="Jobs at once" value={form.concurrency} options={JOBS} onChange={(concurrency) => set({ concurrency })} />
      </Row>
      <Row title="Daily token budget" desc="For every factory together, over the last 24 hours. Jobs wait once it's spent.">
        <Select label="Daily token budget" value={daily} options={BUDGETS} onChange={onDaily} />
      </Row>
      <Label>When it stops for you</Label>
      <Row title="Approve every plan" desc={form.pauseAll ? "Every job waits for your OK before it builds." : "Only plans intake rates risky wait for your OK; the rest build straight away."}>
        <Switch on={form.pauseAll} label="Approve every plan" onChange={() => set({ pauseAll: !form.pauseAll })} />
      </Row>
      <Row title="Send back to the builder" desc="How often a failed check or review goes back for another try before the job waits for you.">
        <Select label="Send back to the builder" value={form.roundCap} options={SEND_BACKS} onChange={(roundCap) => set({ roundCap })} />
      </Row>
      <Label>Protected folders</Label>
      <ProtectedFolders list={form.protectedPaths} onChange={(protectedPaths) => set({ protectedPaths })} />
    </>
  );
}

/** Folders the crew may read and never change. */
function ProtectedFolders({ list, onChange }: { list: string[]; onChange: (list: string[]) => void }) {
  const [adding, setAdding] = useState("");
  const add = () => {
    const p = adding.trim();
    if (p && !list.includes(p)) onChange([...list, p]);
    setAdding("");
  };
  return (
    <div className="set-row fx-protected">
      <span className="col gap8 grow minw0">
        <span className="small dim">The crew can read these, never change them.</span>
        {list.length > 0 && (
          <span className="fx-protected-list">
            {list.map((p) => (
              <span key={p} className="fx-path mono">
                {p}
                <button type="button" title="Unprotect it" aria-label={`Unprotect ${p}`} onClick={() => onChange(list.filter((x) => x !== p))}>
                  <Stroke d={ICON.close} size={11} width={2.4} />
                </button>
              </span>
            ))}
          </span>
        )}
      </span>
      <input
        className="field mono fx-setup-input short"
        aria-label="Folder to protect"
        placeholder="migrations/"
        value={adding}
        onChange={(e) => setAdding(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && add()}
      />
      <button type="button" className="btn-line" disabled={!adding.trim()} onClick={add}>
        Protect
      </button>
    </div>
  );
}

export function PullsSection({ form, set }: FormEdit) {
  return (
    <>
      <Row title="Branch names" desc="Fill-ins: {id} {slug} {key} {number} {team}">
        <input className="field mono fx-setup-input" aria-label="Branch names" value={form.branch} onChange={(e) => set({ branch: e.target.value })} />
      </Row>
      <div className="set-row fx-footer-row">
        <span className="col gap2 grow">
          <span className="strong">Pull request footer</span>
          <span className="small dim">Added to the end of every pull request. Fill-ins: {"{key} {id} {url}"}</span>
        </span>
        <textarea
          className="field mono fx-setup-input fx-footer-text"
          aria-label="Pull request footer"
          placeholder="Closes {key}"
          value={form.prFooter}
          onChange={(e) => set({ prFooter: e.target.value })}
        />
      </div>
    </>
  );
}
