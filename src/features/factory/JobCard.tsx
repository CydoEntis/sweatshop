import { useState } from "react";
import { compactNumber, folderColor, minSec, shortAgo } from "../../shared/format";
import { AgentLogo, ICON, Stroke } from "../../shared/ui/Icons";
import { Dots } from "../../shared/ui/Dots";
import { approveTo, cardState, chipName, GATE, prLink, sendBackTo, type CardState, type FloorJob } from "./line";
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

/** The id, repo, risk and flags along a card's top. */
function CardTop({ job, many }: { job: FloorJob; many: boolean }) {
  const j = job.view.job;
  const risk = j?.risk ? RISK[j.risk] : undefined;
  return (
    <div className="fx-card-top">
      <span className="mono fx-id">{j?.ticket.key ?? "?"}</span>
      {many && (
        <span className="fx-repo ellipsis">
          <i style={{ background: folderColor(job.repo.name) }} />
          {job.repo.name}
        </span>
      )}
      <span className="grow" />
      {risk && <span className={`fx-risk ${risk.cls}`}>{risk.name}</span>}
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
function CardFoot({ job, state, now, acts }: { job: FloorJob; state: CardState; now: number; acts: CardActs }) {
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
  const link = prLink(job.repo, j?.pr ?? null);
  const finished = job.view.notes.finished;
  return (
    <div className={`fx-shipped${state.kind === "closed" ? " closed" : ""}`} onClick={() => acts.open(job.view.dir)}>
      <div className="row gap6">
        <Stroke d={state.kind === "closed" ? ICON.close : ICON.tick} size={12} width={2.8} />
        <span className="mono fx-id">{j?.ticket.key}</span>
        <span className="grow" />
        {finished && <span className="tiny faint">{shortAgo(now - finished * 1000)}</span>}
      </div>
      <span className="fx-title clamp2">{j?.title}</span>
      {state.kind === "closed" && <span className="tiny dim">{state.why}</span>}
      {link && j?.pr && (
        <a className="fx-pr mono" href={link} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>
          PR #{j.pr} <Stroke d={ICON.out} size={10} width={2.4} />
        </a>
      )}
    </div>
  );
}

/** One job on the line, drawn for what it's doing now. */
export function JobCard({ job, active, held, many, dense, now, sentBackAt, acts }: { job: FloorJob; active: boolean; held?: string; many: boolean; dense: boolean; now: number; sentBackAt?: number; acts: CardActs }) {
  const state = cardState(job.view, active, held);
  const j = job.view.job;
  const fresh = sentBackAt !== undefined && now - sentBackAt < SENT_BACK_MS;
  const kind = fresh ? "sentBack" : state.kind;
  const title = state.kind === "reading" ? `Reading ${j?.ticket.key ?? "the ticket"}…` : state.kind === "unread" ? "Couldn't read the ticket" : (j?.title ?? "A broken job");
  return (
    <article className={`fx-card is-${kind}${dense ? " dense" : ""}`} aria-label={`${j?.ticket.key ?? "Job"}: ${title}`}>
      <CardTop job={job} many={many} />
      <button type="button" className={`fx-title clamp2${state.kind === "reading" ? " muted" : ""}`} onClick={() => acts.open(job.view.dir)}>
        {title}
      </button>
      {state.kind === "reading" && (
        <span className="fx-doing row gap6">
          <Dots color="var(--dim2)" small /> Reading the ticket
        </span>
      )}
      {state.kind === "working" && (
        <>
          <span className="fx-doing">{state.doing}</span>
          <span className="fx-bar" aria-hidden>
            <i />
          </span>
        </>
      )}
      {state.kind === "queued" && <span className="fx-doing faint">{state.why}</span>}
      {(kind === "sentBack" || state.kind === "sentBack") && (
        <span className="fx-sent">
          <Stroke d={ICON.back} size={12} width={2.4} /> Sent back · round {j?.rounds.length ?? 1}
        </span>
      )}
      {state.kind === "unread" &&
        (dense ? (
          <button type="button" className="btn-hot fx-paste-open" onClick={() => acts.open(job.view.dir)}>
            Paste text
          </button>
        ) : (
          <PasteBox job={job} acts={acts} why={state.why} />
        ))}
      {state.kind === "waiting" && (
        <div className="fx-wait">
          <strong className="clamp2">{state.reason}</strong>
          {!dense && state.note && <span className="tiny dim clamp2">{state.note}</span>}
          <QuickDecide job={job} acts={acts} />
        </div>
      )}
      {state.kind === "stalled" && (
        <div className="fx-stall">
          <span className="col grow minw0">
            <strong>STALLED</strong>
            {!dense && <span className="mono tiny clamp2">{state.why}</span>}
          </span>
          <button type="button" className="fx-retry" title="Try it again" aria-label="Try it again" onClick={() => acts.act({ do: "retry", job: job.view.dir })}>
            <Stroke d={ICON.retry} size={14} width={2.4} />
          </button>
        </div>
      )}
      {state.kind === "broken" && <span className="mono tiny dim clamp2">{state.why}</span>}
      {!dense && <Rounds job={job} />}
      <CardFoot job={job} state={state} now={now} acts={acts} />
    </article>
  );
}
