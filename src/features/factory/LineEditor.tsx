import { useState, type ReactNode } from "react";
import type { Line, LineReviewer, LineView, Pick } from "../../shared/api";
import { ICON, Stroke } from "../../shared/ui/Icons";
import { Select } from "../../shared/ui/Select";
import { Label } from "../settings/controls";
import { CODE_REVIEWER, CUSTOM, newReviewer, pickFrom, pickValue, REVIEWER_BUILT_INS, shownText, STATIONS } from "./lineEdit";

type BuiltIns = readonly { name: string; label: string }[];

/** One station or reviewer: its number, what it does, who works it, and their instructions when opened. */
function StationCard({
  n,
  title,
  about,
  side,
  view,
  pick,
  builtIns,
  onPick,
}: {
  n: string;
  title: ReactNode;
  about: ReactNode;
  side?: ReactNode;
  view: LineView;
  pick: Pick;
  builtIns: BuiltIns;
  onPick: (p: Pick) => void;
}) {
  const [open, setOpen] = useState(false);
  const text = shownText(view, pick);
  const options = [
    ...builtIns.map((b) => ({ value: `builtIn:${b.name}`, name: builtIns.length > 1 ? `Sweatshop's ${b.label}` : "Sweatshop's own", desc: "Ready to go. Edit it to start from these words." })),
    { value: CUSTOM, name: "My own instructions", desc: "Written here and kept in the repo's .factory/agents/." },
    ...view.repoAgents.map((name) => ({ value: `repo:${name}`, name, desc: `The repo's .claude/agents/${name}.md` })),
  ];
  const writing = pick.kind === "custom";
  return (
    <div className="fx-st">
      <div className="fx-st-row">
        <span className="fx-st-n mono">{n}</span>
        <span className="col gap2 grow minw0">
          {title}
          <span className="small dim">{about}</span>
        </span>
        <Select label="Who works it" value={pickValue(pick)} options={options} onChange={(v) => onPick(pickFrom(v, pick, view))} />
        {text !== undefined && (
          <button type="button" className="btn-line fx-st-open" aria-expanded={open} onClick={() => setOpen(!open)}>
            <Stroke d={writing ? ICON.pencil : ICON.eye} size={13} width={2.2} />
            {open ? "Hide" : writing ? "Edit" : "Read"}
          </button>
        )}
        {side}
      </div>
      {open && text !== undefined && (
        <div className="fx-st-text">
          {writing ? (
            <textarea className="field mono" aria-label="Instructions" value={text} spellCheck={false} onChange={(e) => onPick({ kind: "custom", text: e.target.value })} />
          ) : (
            <>
              <pre className="mono">{text}</pre>
              <button type="button" className="btn-line fx-st-open" onClick={() => onPick({ kind: "custom", text })}>
                <Stroke d={ICON.pencil} size={13} width={2.2} />
                Make my own from these
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function ReviewerCard({ view, reviewer, n, onChange, onRemove }: { view: LineView; reviewer: LineReviewer; n: string; onChange: (r: LineReviewer) => void; onRemove: () => void }) {
  const code = reviewer.name === CODE_REVIEWER && reviewer.when === null;
  const named = <input className="field mono fx-st-name" aria-label="Reviewer name" value={reviewer.name} onChange={(e) => onChange({ ...reviewer, name: e.target.value.toLowerCase() })} />;
  const joins = (
    <span className="row gap6">
      Joins when intake flags
      <input
        className="field mono fx-st-area"
        aria-label="Area that brings this reviewer in"
        placeholder="any change"
        value={reviewer.when ?? ""}
        onChange={(e) => onChange({ ...reviewer, when: e.target.value.trim().toLowerCase() || null })}
      />
    </span>
  );
  return (
    <StationCard
      n={n}
      title={code ? <span className="strong">Code</span> : named}
      about={code ? "Reviews every change. Always on." : joins}
      view={view}
      pick={reviewer.pick}
      builtIns={REVIEWER_BUILT_INS}
      onPick={(pick) => onChange({ ...reviewer, pick })}
      side={
        !code && (
          <button type="button" className="icon-btn" title={`Remove the ${reviewer.name} reviewer`} aria-label={`Remove the ${reviewer.name} reviewer`} onClick={onRemove}>
            <Stroke d={ICON.close} size={13} width={2.4} />
          </button>
        )
      }
    />
  );
}

/** Who works each station: Sweatshop's own agents, instructions written here, or the repo's agent files. */
export function LineEditor({ view, line, onChange }: { view: LineView; line: Line; onChange: (line: Line) => void }) {
  const setReviewer = (i: number, r: LineReviewer) => onChange({ ...line, review: line.review.map((x, k) => (k === i ? r : x)) });
  const station = (s: (typeof STATIONS)[number]) => (
    <StationCard
      key={s.key}
      n={String(s.n)}
      title={<span className="strong">{s.name}</span>}
      about={s.does}
      view={view}
      pick={line[s.key]}
      builtIns={[{ name: s.builtIn, label: "own" }]}
      onPick={(pick) => onChange({ ...line, [s.key]: pick })}
    />
  );
  return (
    <div className="fx-line">
      {STATIONS.slice(0, 3).map(station)}
      <Label>4 · Inspection</Label>
      <span className="small dim fx-line-note">The change passes only when every reviewer passes it. A reviewer with an area joins only when intake flags that area.</span>
      {line.review.map((r, i) => (
        <ReviewerCard
          key={i}
          view={view}
          reviewer={r}
          n={`4${String.fromCharCode(97 + i)}`}
          onChange={(next) => setReviewer(i, next)}
          onRemove={() => onChange({ ...line, review: line.review.filter((_, k) => k !== i) })}
        />
      ))}
      <button type="button" className="btn-line fx-add-reviewer" onClick={() => onChange({ ...line, review: [...line.review, newReviewer(line, view)] })}>
        <Stroke d={ICON.plus} size={13} width={2.4} />
        Add a reviewer
      </button>
      <Label>Last</Label>
      {STATIONS.slice(3).map(station)}
    </div>
  );
}
