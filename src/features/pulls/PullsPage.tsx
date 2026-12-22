import { useEffect, useMemo, useState } from "react";
import { errorText, openWeb, pullDetail, remoteOf, type PullDetail, type PullState } from "../../shared/api";
import { reportError } from "../../shared/problems";
import { folderColor, plural } from "../../shared/format";
import { ErrorNote } from "../../shared/ui/ErrorNote";
import { ICON, Stroke } from "../../shared/ui/Icons";
import { Age, Initials, LabelChip, Labels } from "../../shared/ui/PageBits";
import { Select } from "../../shared/ui/Select";
import { Skeleton } from "../../shared/ui/Skeleton";
import { Markdown } from "../chat/Markdown";
import { Switch } from "../settings/controls";
import { checkState, filterCounts, filterRows, inScope, PULL_FILTERS, PULL_SORTS, pullProblem, searchRows, sortRows, type PullFilter, type PullRow, type PullScope, type PullSort } from "./pulls";
import type { Pulls } from "./usePulls";

const STATES: { value: PullState; name: string }[] = [
  { value: "open", name: "Open" },
  { value: "merged", name: "Merged" },
  { value: "closed", name: "Closed" },
  { value: "all", name: "All" },
];
const SCOPE_ALL = "all";
const SCOPE_FACTORY = "factory";
const COPIED_MS = 1400;

const scopeValue = (s: PullScope) => (s.kind === "repo" ? s.repo : s.kind);
const scopeOf = (v: string): PullScope => (v === SCOPE_ALL || v === SCOPE_FACTORY ? { kind: v } : { kind: "repo", repo: v });
const repoName = (repo: string) => repo.split("/")[1] ?? repo;

/** Every project's pull requests, or the factory's, or one repo's. Read only: Sweatshop never merges, approves or comments. */
export function PullsPage({
  pulls,
  now,
  back,
  onOpenJob,
  onCopied,
}: {
  pulls: Pulls;
  now: number;
  back?: { label: string; go: () => void };
  onOpenJob: (dir: string) => void;
  onCopied: (what: string) => void;
}) {
  const [filter, setFilter] = useState<PullFilter>("all");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<PullSort>("updated");
  const [up, setUp] = useState(false);
  const [picked, setPicked] = useState<string>();
  const repos = useMemo(() => [...new Set(pulls.rows.map((r) => r.page.repo))].sort(), [pulls.rows]);
  const scoped = inScope(pulls.rows, pulls.scope);
  const counts = filterCounts(scoped);
  const shown = sortRows(searchRows(filterRows(scoped, filter), search), sort, up);
  const pickedRow = shown.find((r) => rowId(r) === picked);
  const problems = Object.entries(pulls.loaded).filter(([, l]) => l.error);
  const cut = Object.values(pulls.loaded).some((l) => l.page?.more);
  const filters = PULL_FILTERS.filter((f) => !(f.id === "factory" && pulls.scope.kind === "factory"));
  const copy = (text: string, what: string) =>
    navigator.clipboard.writeText(text).then(
      () => onCopied(what),
      (e: unknown) => reportError("Couldn't copy", e),
    );

  return (
    <div className="pg-host">
      <div className={`pg${pickedRow ? " with-side" : ""}`}>
        <div className="pg-main">
          {back && (
            <button type="button" className="pg-back" onClick={back.go}>
              <Stroke d={ICON.left} size={13} width={2.4} />
              {back.label}
            </button>
          )}
          <header className="pg-head">
            <h1 className="disp it">Pull requests</h1>
            <Select
              label="Show"
              value={scopeValue(pulls.scope)}
              options={[
                { value: SCOPE_ALL, name: "All projects", desc: `${plural(pulls.rows.length, "pull request")} across your repos` },
                { value: SCOPE_FACTORY, name: "Factory", desc: "The ones the factory opened" },
                ...repos.map((r) => ({ value: r, name: repoName(r), desc: r, extra: <i className="fx-dot" style={{ background: folderColor(repoName(r)) }} /> })),
              ]}
              onChange={(v) => pulls.setScope(scopeOf(v))}
            />
            <span className="grow" />
            <Select label="State" value={pulls.query.state} options={STATES} onChange={(state) => pulls.setQuery({ ...pulls.query, state })} />
            <button type="button" className="pg-refresh" disabled={pulls.loading} onClick={pulls.refresh} title="Ask GitHub again">
              <Stroke d={ICON.retry} size={13} />
              {pulls.loading ? "Updating…" : "Updated"}
            </button>
          </header>

          <div className="pg-filters" role="radiogroup" aria-label="Filter">
            {filters.map((f) => (
              <button
                key={f.id}
                type="button"
                role="radio"
                aria-checked={filter === f.id}
                className={`pg-filter${filter === f.id ? " on" : ""}${f.id === "failing" && counts.failing ? " bad" : ""}`}
                onClick={() => setFilter(f.id)}
              >
                {f.name}
                <span className="pg-count">{counts[f.id]}</span>
              </button>
            ))}
          </div>
          <div className="pg-tools">
            <label className="pg-search">
              <Stroke d={ICON.search} size={13} />
              <input className="field" placeholder="Search #, title, branch, label, job" value={search} onChange={(e) => setSearch(e.target.value)} />
            </label>
            <span className="pg-switch">
              <Switch on={pulls.query.mine} label="Mine" onChange={() => pulls.setQuery({ ...pulls.query, mine: !pulls.query.mine })} />
              Mine
            </span>
            <span className="grow" />
            <Select label="Sort" value={sort} options={PULL_SORTS.map((s) => ({ value: s.id, name: `Sort: ${s.name}` }))} onChange={setSort} />
            <button
              type="button"
              className="icon-btn"
              aria-label={up ? "Oldest first" : "Newest first"}
              title={up ? "Oldest, smallest or lowest first" : "Newest, biggest or highest first"}
              onClick={() => setUp(!up)}
            >
              <Stroke d={up ? ICON.up : ICON.down} size={13} width={2.4} />
            </button>
          </div>

          {cut && <p className="pg-note small dim">More than 50 open in a repo. Showing the newest 50; search to narrow.</p>}
          {problems.map(([key, l]) => (
            <Problem key={key} error={l.error ?? ""} name={pulls.sources.find((s) => s.key === key)?.name ?? key} onCopied={onCopied} />
          ))}

          <div className="pg-table scrolly" role="table" aria-label="Pull requests">
            <div className="pg-row pg-th pr-cols" role="row">
              <span />
              <span>#</span>
              <span>Pull request</span>
              <span>Checks</span>
              <span>
                <span className="th-wide">Review</span>
              </span>
              <span>Size</span>
              <span>
                <span className="th-wide">Updated</span>
                <span className="th-narrow">Age</span>
              </span>
              <span />
            </div>
            {pulls.loading && pulls.rows.length === 0 ? (
              <Skeleton rows={6} label="Loading pull requests" widths={["90%", "75%", "85%", "70%"]} icon />
            ) : shown.length === 0 ? (
              <Empty any={scoped.length > 0} sources={pulls.sources.length} />
            ) : (
              shown.map((r) => (
                <Row
                  key={rowId(r)}
                  r={r}
                  now={now}
                  many={pulls.scope.kind !== "repo"}
                  on={rowId(r) === picked}
                  onPick={() => setPicked(rowId(r) === picked ? undefined : rowId(r))}
                  onOpenJob={onOpenJob}
                  onCopyBranch={() => void copy(r.pull.branch, "Branch copied")}
                />
              ))
            )}
          </div>
        </div>
        {pickedRow && <Preview r={pickedRow} now={now} onClose={() => setPicked(undefined)} onOpenJob={onOpenJob} onCopyBranch={() => void copy(pickedRow.pull.branch, "Branch copied")} />}
      </div>
    </div>
  );
}

const rowId = (r: PullRow) => `${r.page.repo}#${r.pull.number}`;

function open(url: string | null) {
  if (url) openWeb(url).catch((e: unknown) => reportError("Couldn't open the link", e));
}

function Row({
  r,
  now,
  many,
  on,
  onPick,
  onOpenJob,
  onCopyBranch,
}: {
  r: PullRow;
  now: number;
  many: boolean;
  on: boolean;
  onPick: () => void;
  onOpenJob: (dir: string) => void;
  onCopyBranch: () => void;
}) {
  const { pull: p, job } = r;
  return (
    <div className={`pg-row pr-cols${on ? " on" : ""}`} role="row" tabIndex={0} onClick={onPick} onKeyDown={(e) => e.key === "Enter" && onPick()}>
      <span className={`pr-icon ${p.draft ? "draft" : p.state}`} title={p.draft ? "Draft" : p.state === "merged" ? "Merged" : p.state === "closed" ? "Closed" : "Ready"}>
        <Stroke d={p.draft ? ICON.draft : ICON.pull} size={15} width={2} />
      </span>
      <span className="mono dim">#{p.number}</span>
      <span className="pr-main">
        <span className="pr-title-line">
          <span className="pr-title ellipsis">{p.title}</span>
          {p.draft && <span className="pg-tag">Draft</span>}
          <Labels labels={p.labels} max={2} />
        </span>
        <span className="pr-sub">
          {job?.view.job && <JobMark ticket={job.view.job.ticket.key} onOpen={() => onOpenJob(job.view.dir)} />}
          {p.author && <Initials name={p.author} bot={p.bot} />}
          <span className="mono ellipsis pr-branch">
            {p.branch} → {p.base}
          </span>
          {many && (
            <span className="pr-repo">
              <i className="fx-dot" style={{ background: folderColor(repoName(r.page.repo)) }} />
              {repoName(r.page.repo)}
            </span>
          )}
        </span>
      </span>
      <Checks checks={p.checks} />
      <Review review={p.review} />
      <Size p={p} />
      <Age at={p.updated} now={now} />
      <span className="pg-actions" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="icon-btn" title="Open on GitHub" aria-label="Open on GitHub" disabled={!p.url} onClick={() => open(p.url)}>
          <Stroke d={ICON.out} size={13} />
        </button>
        <button type="button" className="icon-btn" title="Open the factory job" aria-label="Open the factory job" disabled={!job} onClick={() => job && onOpenJob(job.view.dir)}>
          <Stroke d={ICON.factory} size={13} />
        </button>
        <button type="button" className="icon-btn" title="Copy the branch" aria-label="Copy the branch" onClick={onCopyBranch}>
          <Stroke d={ICON.copy} size={13} />
        </button>
      </span>
    </div>
  );
}

function JobMark({ ticket, onOpen }: { ticket: string; onOpen: () => void }) {
  return (
    <button
      type="button"
      className="pr-job mono"
      title="Opened by the factory: open its job"
      onClick={(e) => {
        e.stopPropagation();
        onOpen();
      }}
    >
      <Stroke d={ICON.factory} size={11} />
      {ticket}
    </button>
  );
}

function Checks({ checks }: { checks: PullRow["pull"]["checks"] }) {
  const state = checkState(checks);
  const label = `${checks.passed} passed, ${checks.failed} failed, ${checks.running} running`;
  return (
    <span className={`pr-checks ${state}`} title={label} aria-label={label}>
      <i aria-hidden />
      {state === "none" ? (
        <span className="dim tiny">none</span>
      ) : (
        <>
          {checks.passed > 0 && <span className="good">✓ {checks.passed}</span>}
          {checks.failed > 0 && <span className="bad">✕ {checks.failed}</span>}
          {checks.running > 0 && <span className="amber">● {checks.running}</span>}
        </>
      )}
    </span>
  );
}

const REVIEW: Record<"approved" | "changes" | "required", { word: string; icon: string }> = {
  approved: { word: "Approved", icon: ICON.tick },
  changes: { word: "Changes", icon: ICON.pencil },
  required: { word: "Review", icon: ICON.eye },
};

function Review({ review }: { review: PullRow["pull"]["review"] }) {
  if (!review) return <span className="dim tiny">—</span>;
  const r = REVIEW[review];
  return (
    <span className={`pr-review ${review}`} title={review === "required" ? "Needs review" : r.word}>
      <Stroke d={r.icon} size={13} width={2.2} />
      <span className="pr-review-word">{r.word}</span>
    </span>
  );
}

/** Additions and deletions as words and one bar, with the file count. */
function Size({ p }: { p: { additions: number; deletions: number; files: number } }) {
  const total = p.additions + p.deletions || 1;
  return (
    <span className="pr-size">
      <span className="mono">
        <span className="good">+{p.additions}</span> <span className="bad">−{p.deletions}</span>
      </span>
      <span className="pr-size-bar" aria-hidden>
        <i style={{ width: `${(p.additions / total) * 100}%` }} />
      </span>
      <span className="tiny dim">{plural(p.files, "file")}</span>
    </span>
  );
}

function Preview({ r, now, onClose, onOpenJob, onCopyBranch }: { r: PullRow; now: number; onClose: () => void; onOpenJob: (dir: string) => void; onCopyBranch: () => void }) {
  const { pull: p, job } = r;
  const [detail, setDetail] = useState<PullDetail>();
  const [error, setError] = useState<string>();
  useEffect(() => {
    let live = true;
    setDetail(undefined);
    setError(undefined);
    pullDetail(r.source.folder, p.number, remoteOf(r.source.machine)).then(
      (d) => live && setDetail(d),
      (e: unknown) => live && setError(errorText(e)),
    );
    return () => {
      live = false;
    };
  }, [r.source.folder, r.source.machine, p.number]);
  const failing = detail?.failing ?? [];
  return (
    <aside className="pg-side scrolly" aria-label={`Pull request #${p.number}`}>
      <div className="row gap8">
        <span className={`pr-icon ${p.draft ? "draft" : p.state}`}>
          <Stroke d={p.draft ? ICON.draft : ICON.pull} size={14} width={2} />
        </span>
        <span className="tiny dim">{p.draft ? "Draft" : p.state === "open" ? "Ready" : p.state}</span>
        <span className="mono tiny dim">#{p.number}</span>
        <span className="grow" />
        <button type="button" className="icon-btn" aria-label="Close the preview" onClick={onClose}>
          <Stroke d={ICON.close} size={12} />
        </button>
      </div>
      <h2 className="pg-side-title">{p.title}</h2>
      <span className="mono tiny dim">
        {p.branch} → {p.base}
      </span>
      {p.labels.length > 0 && (
        <span className="pg-labels wrap">
          {p.labels.map((l) => (
            <LabelChip key={l.name} {...l} />
          ))}
        </span>
      )}
      <dl className="pg-props">
        <dt>Author</dt>
        <dd>
          {p.author ? (
            <span className="row gap6">
              <Initials name={p.author} bot={p.bot} />
              {p.author}
            </span>
          ) : (
            "—"
          )}
        </dd>
        {job?.view.job && (
          <>
            <dt>Factory job</dt>
            <dd>
              <JobMark ticket={job.view.job.ticket.key} onOpen={() => onOpenJob(job.view.dir)} />
            </dd>
          </>
        )}
        <dt>Checks</dt>
        <dd>
          <Checks checks={p.checks} />
        </dd>
        <dt>Review</dt>
        <dd>
          <Review review={p.review} />
        </dd>
        <dt>Size</dt>
        <dd className="mono">
          <span className="good">+{p.additions}</span> <span className="bad">−{p.deletions}</span> · {plural(p.files, "file")}
        </dd>
        <dt>Updated</dt>
        <dd>
          <Age at={p.updated} now={now} /> ago
        </dd>
      </dl>
      {failing.length > 0 && <div className="pg-failing">{failing.map((f) => `${f} failed`).join(" · ")}</div>}
      {error && <ErrorNote className="small" lead="Couldn't read the rest of it" text={error} />}
      {!detail && !error && <Skeleton rows={4} label="Loading the pull request" />}
      {detail && (
        <>
          {detail.body.trim() ? <Markdown text={detail.body} /> : <p className="small dim">No description.</p>}
          {detail.files.length > 0 && (
            <div className="col gap4">
              <span className="pg-kicker">Files · {detail.files.length}</span>
              {detail.files.map((f) => (
                <span key={f.path} className="pg-file">
                  <span className="mono ellipsis grow">{f.path}</span>
                  <span className="mono tiny">
                    <span className="good">+{f.additions}</span> <span className="bad">−{f.deletions}</span>
                  </span>
                </span>
              ))}
            </div>
          )}
        </>
      )}
      <div className="row gap6 wrap">
        <button type="button" className="pg-btn primary" disabled={!p.url} onClick={() => open(p.url)}>
          <Stroke d={ICON.out} size={12} />
          Open on GitHub
        </button>
        {job?.view.job && (
          <button type="button" className="pg-btn" onClick={() => onOpenJob(job.view.dir)}>
            <Stroke d={ICON.factory} size={12} />
            Open job {job.view.job.ticket.key}
          </button>
        )}
        <button type="button" className="pg-btn" onClick={onCopyBranch}>
          <Stroke d={ICON.copy} size={12} />
          Copy branch
        </button>
      </div>
      <p className="tiny faint">Sweatshop never merges, approves or comments. Do that on GitHub.</p>
    </aside>
  );
}

function Empty({ any, sources }: { any: boolean; sources: number }) {
  if (sources === 0) return <p className="pg-empty">No git projects yet. Open one, or set up the factory, and its pull requests show here.</p>;
  return <p className="pg-empty">{any ? "Nothing matches. Clear the search or pick another filter." : "No open pull requests."}</p>;
}

/** Why one folder's pull requests couldn't be listed, and what to do about it. */
function Problem({ error, name, onCopied }: { error: string; name: string; onCopied: (what: string) => void }) {
  const [copied, setCopied] = useState(false);
  const kind = pullProblem(error);
  if (kind === "notGithub") return null;
  if (kind === "signedOut" || kind === "noGh") {
    const say =
      kind === "noGh" ? "The GitHub CLI isn't installed, so pull requests can't be listed. Install it from cli.github.com, then sign in:" : "The GitHub CLI isn't signed in. Run this in a terminal:";
    return (
      <div className="pg-problem row gap8">
        <span className="grow small">{say}</span>
        <button
          type="button"
          className="pg-btn mono"
          onClick={() =>
            void navigator.clipboard.writeText("gh auth login").then(
              () => {
                setCopied(true);
                onCopied("Copied gh auth login");
                window.setTimeout(() => setCopied(false), COPIED_MS);
              },
              (e: unknown) => reportError("Couldn't copy", e),
            )
          }
        >
          {copied ? "Copied" : "gh auth login"}
        </button>
      </div>
    );
  }
  return <ErrorNote className="small pg-problem" lead={kind === "offline" ? `Couldn't reach GitHub for ${name}` : `Couldn't list ${name}'s pull requests`} text={error} />;
}
