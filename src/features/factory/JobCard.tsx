import { useState, type ReactNode } from "react";
import { compactNumber, folderColor, minSec, shortAgo } from "../../shared/format";
import { AgentLogo, ICON, Stroke } from "../../shared/ui/Icons";
import { approveTo, cardState, chipName, GATE, jobLabel, prLink, sendBackTo, type CardState, type FloorJob } from "./line";
import type { FactoryAct } from "../../shared/api";
import { SENT_BACK_MS } from "./useFactory";

export type CardActs = {
  open: (dir: string) => void;
  act: (a: FactoryAct) => void;
};

const RISK: Record<string, { name: string; cls: string }> = {
  medium: { name: "Medium risk", cls: "risk-mid" },
  high: { name: "High risk", cls: "risk-high" },
};

const FLAG: Record<string, { d: string; title: string }> = {
  ui: { d: ICON.screen, title: "Touches the UI: a UI reviewer reads it too" },
  security: { d: ICON.shield, title: "Touches security: a security reviewer reads it too" },
};

/** The id, repo and flags along a card's top. */
function CardTop({ job, many }: { job: FloorJob; many: boolean }) {
  const j = job.view.job;
  return (
    <div className="fx-card-top">
      <span className="mono fx-id">{jobLabel(job.view)}</span>
      {many && (
        <span className="fx-repo ellipsis">
          <i style={{ background: folderColor(job.repo.name) }} />
          {job.repo.name}
        </span>
      )}
      <span className="grow" />
      {j?.flags.map((f) =>
        FLAG[f] ? (
          <span key={f} className="fx-flag" title={FLAG[f].title}>
            <Stroke d={FLAG[f].d} size={12} width={2} />
          </span>
        ) : null,
      )}
    </div>
  );
}

type Chip = { tone: string; name: string };

const CHIPS: Record<string, Chip> = {
  working: { tone: "running", name: "Running" },
  reading: { tone: "running", name: "Reading" },
  queued: { tone: "queued", name: "Queued" },
  waiting: { tone: "waiting", name: "Waiting" },
  unread: { tone: "waiting", name: "Needs ticket" },
  sentBack: { tone: "sent", name: "Sent back" },
  stalled: { tone: "stalled", name: "Stalled" },
  shipped: { tone: "shipped", name: "Shipped" },
  closed: { tone: "closed", name: "Closed" },
  broken: { tone: "closed", name: "Broken" },
};

/** The state chip: its colour is the first thing to read on a card. */
const stateChip = (kind: string): Chip => CHIPS[kind] ?? { tone: "closed", name: "Broken" };

/** The one line under the title; the whole text is in the job's drawer. */
function summaryOf(state: CardState, rounds: number): string {
  switch (state.kind) {
    case "reading":
      return "Reading the ticket";
    case "working":
      return state.doing;
    case "sentBack":
      return `Round ${rounds}: fixing what review found`;
    case "waiting":
      return state.note ? `${state.reason} · ${state.note}` : state.reason;
    case "shipped":
      return "";
    default:
      return state.why;
  }
}

/** Pass and fail chips for each round's reviewers; older rounds fade. */
export function Rounds({ job, all = false }: { job: FloorJob; all?: boolean }) {
  const rounds = job.view.job?.rounds ?? [];
  const shown = (all ? rounds : rounds.slice(-2)).map((r, i, list) => ({ r, n: rounds.length - list.length + i + 1 })).filter(({ r }) => Object.keys(r).some((k) => k !== GATE || r[k] !== "running"));
  if (!shown.length) return null;
  return (
    <div className="fx-rounds">
      {shown.map(({ r, n }) => (
        <div key={n} className={`fx-round${n === rounds.length ? " last" : ""}`}>
          <span className="mono">R{n}</span>
          {Object.entries(r)
            .filter(([, m]) => m !== "running")
            .map(([name, m]) => (
              <span key={name} className={`fx-chip ${m}`}>
                <Stroke d={m === "pass" ? ICON.tick : ICON.close} size={10} width={3} />
                {chipName(name)}
              </span>
            ))}
        </div>
      ))}
    </div>
  );
}

/** Tokens, time and the jump to the job's details along a card's foot. */
function CardFoot({ job, state, now, acts, children }: { job: FloorJob; state: CardState; now: number; acts: CardActs; children?: ReactNode }) {
  const j = job.view.job;
  const since = state.kind === "working" ? state.since : null;
  return (
    <div className="fx-card-foot">
      <span className="fx-crew" title={`Worked by ${job.repo.settings.provider === "codex" ? "Codex" : "Claude Code"}`}>
        <AgentLogo provider={job.repo.settings.provider} size={13} />
      </span>
      <span className="mono dim">{compactNumber(j?.tokens ?? 0)}</span>
      {since && <span className="mono dim fx-time">{minSec(now - since)}</span>}
      <span className="grow" />
      {children}
      <button type="button" className="fx-jump" title="Open the job" aria-label="Open the job" onClick={() => acts.open(job.view.dir)}>
        <Stroke d={ICON.out} size={13} width={2.2} />
      </button>
    </div>
  );
}

/** The paste box on a card whose ticket the agent couldn't read. */
export function PasteBox({ job, acts, why }: { job: FloorJob; acts: CardActs; why: string }) {
  const [text, setText] = useState("");
  return (
    <div className="fx-paste">
      <strong>Paste the ticket instead</strong>
      <span className="tiny dim">{why}</span>
      <textarea className="field fx-paste-text" placeholder="Title on the first line, then the details" value={text} onChange={(e) => setText(e.target.value)} />
      <button type="button" className="btn-hot" disabled={!text.trim()} onClick={() => acts.act({ do: "paste", job: job.view.dir, text })}>
        <Stroke d={ICON.send} size={13} width={2.4} />
        Use this text
      </button>
    </div>
  );
}

/** Approve and send back, as icons on a waiting card. The full decision is in the drawer. */
function QuickDecide({ job, acts }: { job: FloorJob; acts: CardActs }) {
  const go = approveTo(job.view);
  const back = sendBackTo(job.view);
  const planWaits = job.view.job?.needs_human?.reason === "spec-approval";
  return (
    <span className="fx-quick">
      {go && (
        <button type="button" className="fx-approve" title={planWaits ? "Approve the plan" : "Try again"} aria-label={planWaits ? "Approve the plan" : "Try again"} onClick={() => acts.act({ do: "goOn", job: job.view.dir, to: go })}>
          <Stroke d={ICON.tick} size={14} width={2.8} />
        </button>
      )}
      {back && (
        <button type="button" className="fx-back" title="Send it back with a note" aria-label="Send it back with a note" onClick={() => acts.open(job.view.dir)}>
          <Stroke d={ICON.back} size={14} width={2.4} />
        </button>
      )}
    </span>
  );
}

export function ShippedRow({ job, now, acts }: { job: FloorJob; now: number; acts: CardActs }) {
  const j = job.view.job;
  const state = cardState(job.view, false, undefined);
  const chip = stateChip(state.kind);
  const link = prLink(job.repo, j?.pr ?? null);
  const finished = job.view.notes.finished;
  return (
    <article className={`fx-card is-${state.kind}`} aria-label={`${jobLabel(job.view)}: ${j?.title ?? ""}`}>
      <div className="fx-card-top">
        <span className="mono fx-id">{jobLabel(job.view)}</span>
        <span className="grow" />
        {finished && <span className="tiny dim">{shortAgo(now - finished * 1000)}</span>}
      </div>
      <button type="button" className="fx-title clamp2" onClick={() => acts.open(job.view.dir)}>
        {j?.title}
      </button>
      <div className="fx-chips">
        <span className={`fx-state ${chip.tone}`}>{chip.name}</span>
      </div>
      <span className="fx-sum" title={state.kind === "closed" ? state.why : ""}>
        {state.kind === "closed" ? state.why : "Pull request out"}
      </span>
      <div className="fx-card-foot">
        {link && j?.pr && (
          <a className="fx-pr mono" href={link} target="_blank" rel="noreferrer">
            PR #{j.pr} <Stroke d={ICON.out} size={10} width={2.4} />
          </a>
        )}
        <span className="grow" />
        <button type="button" className="fx-jump" title="Open the job" aria-label="Open the job" onClick={() => acts.open(job.view.dir)}>
          <Stroke d={ICON.out} size={13} width={2.2} />
        </button>
      </div>
    </article>
  );
}

/** One job on the line, drawn for what it's doing now: always the same parts, so the cards line up. */
export function JobCard({ job, active, held, many, now, sentBackAt, acts }: { job: FloorJob; active: boolean; held?: string; many: boolean; now: number; sentBackAt?: number; acts: CardActs }) {
  const state = cardState(job.view, active, held);
  const j = job.view.job;
  const fresh = sentBackAt !== undefined && now - sentBackAt < SENT_BACK_MS;
  const kind = fresh ? "sentBack" : state.kind;
  const title = state.kind === "reading" ? `Reading ${jobLabel(job.view)}…` : state.kind === "unread" ? "Couldn't read the ticket" : (j?.title ?? "A broken job");
  const chip = stateChip(kind);
  const risk = j?.risk ? RISK[j.risk] : undefined;
  const summary = summaryOf(state, j?.rounds.length ?? 1);
  return (
    <article className={`fx-card is-${kind}`} aria-label={`${jobLabel(job.view)}: ${title}`}>
      <CardTop job={job} many={many} />
      <button type="button" className={`fx-title clamp2${state.kind === "reading" ? " muted" : ""}`} onClick={() => acts.open(job.view.dir)}>
        {title}
      </button>
      <div className="fx-chips">
        <span className={`fx-state ${chip.tone}`}>{chip.name}</span>
        {risk && <span className={`fx-risk ${risk.cls}`}>{risk.name}</span>}
      </div>
      <span className={`fx-sum${state.kind === "stalled" || state.kind === "broken" ? " mono" : ""}`} title={summary}>
        {summary}
      </span>
      <CardFoot job={job} state={state} now={now} acts={acts}>
        {state.kind === "unread" && (
          <button type="button" className="fx-act primary" onClick={() => acts.open(job.view.dir)}>
            Paste text
          </button>
        )}
        {state.kind === "stalled" && (
          <button type="button" className="fx-act primary" title="Try it again" onClick={() => acts.act({ do: "retry", job: job.view.dir })}>
            <Stroke d={ICON.retry} size={13} width={2.4} />
            Retry
          </button>
        )}
        {state.kind === "waiting" && <QuickDecide job={job} acts={acts} />}
      </CardFoot>
    </article>
  );
}
