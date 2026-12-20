import { useState } from "react";
import type { Line, LineReviewer, LineView, Pick } from "../../shared/api";
import { ICON, Stroke } from "../../shared/ui/Icons";
import { Select } from "../../shared/ui/Select";
import { CODE_REVIEWER, CUSTOM, newReviewer, pickFrom, pickValue, REVIEWER_BUILT_INS, shownText, STATIONS } from "./lineEdit";

/** The dropdown of where a station's instructions come from, and its instructions under it. */
function Source({
  view,
  pick,
  builtIns,
  open,
  onOpen,
  onPick,
}: {
  view: LineView;
  pick: Pick;
  builtIns: readonly { name: string; label: string }[];
  open: boolean;
  onOpen: () => void;
  onPick: (p: Pick) => void;
}) {
  const text = shownText(view, pick);
  const options = [
    ...builtIns.map((b) => ({
      value: `builtIn:${b.name}`,
      name: builtIns.length > 1 ? `Sweatshop's ${b.label}` : "Sweatshop's built-in",
      desc: "Ready to go. Customise it to start from these words.",
    })),
    { value: CUSTOM, name: "My own instructions", desc: "Written here and kept in .factory/agents/." },
    ...view.repoAgents.map((name) => ({ value: `repo:${name}`, name, desc: `The repo's .claude/agents/${name}.md` })),
  ];
  return (
    <>
      <span className="row gap6 fx-source">
        <Select label="Who works it" value={pickValue(pick)} options={options} onChange={(v) => onPick(pickFrom(v, pick, view))} />
        {text !== undefined && (
          <button
            type="button"
            className={`icon-btn${open ? " on" : ""}`}
            title={open ? "Hide the instructions" : pick.kind === "custom" ? "Edit the instructions" : "Read the instructions"}
            aria-label="Instructions"
            aria-expanded={open}
            onClick={onOpen}
          >
            <Stroke d={pick.kind === "custom" ? ICON.pencil : ICON.lines} size={14} width={2.2} />
          </button>
        )}
      </span>
      {open && text !== undefined && (
        <div className="fx-instructions">
          {pick.kind === "custom" ? (
            <textarea className="field mono" aria-label="Instructions" value={text} spellCheck={false} onChange={(e) => onPick({ kind: "custom", text: e.target.value })} />
          ) : (
            <>
              <pre className="mono">{text}</pre>
              <button type="button" className="btn-line" onClick={() => onPick({ kind: "custom", text })}>
                <Stroke d={ICON.pencil} size={13} width={2.2} />
                Customise
              </button>
            </>
          )}
        </div>
      )}
    </>
  );
}

function ReviewerRow({
  view,
  reviewer,
  open,
  onOpen,
  onChange,
  onRemove,
}: {
  view: LineView;
  reviewer: LineReviewer;
  open: boolean;
  onOpen: () => void;
  onChange: (r: LineReviewer) => void;
  onRemove: () => void;
}) {
  const code = reviewer.name === CODE_REVIEWER && reviewer.when === null;
  return (
    <div className="fx-station fx-reviewer">
      <span className="col gap4 fx-station-name">
        {code ? (
          <strong className="mono">code</strong>
        ) : (
          <input className="field mono" aria-label="Reviewer name" value={reviewer.name} onChange={(e) => onChange({ ...reviewer, name: e.target.value.toLowerCase() })} />
        )}
        {code ? (
          <span className="tiny dim">Every round. It can't be removed.</span>
        ) : (
          <label className="tiny dim row gap6" title="The area intake flags to bring this reviewer in. Empty: every round.">
            Area
            <input
              className="field mono fx-area"
              placeholder="every round"
              value={reviewer.when ?? ""}
              onChange={(e) => onChange({ ...reviewer, when: e.target.value.trim().toLowerCase() || null })}
            />
          </label>
        )}
      </span>
      <span className="col gap6 grow minw0">
        <Source view={view} pick={reviewer.pick} builtIns={REVIEWER_BUILT_INS} open={open} onOpen={onOpen} onPick={(pick) => onChange({ ...reviewer, pick })} />
      </span>
      {!code && (
        <button type="button" className="icon-btn" title={`Remove the ${reviewer.name} reviewer`} aria-label={`Remove the ${reviewer.name} reviewer`} onClick={onRemove}>
          <Stroke d={ICON.close} size={13} width={2.4} />
        </button>
      )}
    </div>
  );
}

/** Who works each station: Sweatshop's own agents, instructions written here, or the repo's agent files. */
export function LineEditor({ view, line, onChange }: { view: LineView; line: Line; onChange: (line: Line) => void }) {
  const [open, setOpen] = useState<string>();
  const toggle = (id: string) => setOpen(open === id ? undefined : id);
  const setReviewer = (i: number, r: LineReviewer) => onChange({ ...line, review: line.review.map((x, k) => (k === i ? r : x)) });
  const station = (s: (typeof STATIONS)[number]) => (
    <div key={s.key} className="fx-station">
      <span className="col gap2 fx-station-name">
        <strong>{s.name}</strong>
        <span className="tiny dim">{s.does}</span>
      </span>
      <span className="col gap6 grow minw0">
        <Source
          view={view}
          pick={line[s.key]}
          builtIns={[{ name: s.builtIn, label: "built-in" }]}
          open={open === s.key}
          onOpen={() => toggle(s.key)}
          onPick={(pick) => onChange({ ...line, [s.key]: pick })}
        />
      </span>
    </div>
  );
  return (
    <div className="fx-line">
      {STATIONS.slice(0, 3).map(station)}
      <div className="fx-station-group">
        <span className="col gap2">
          <strong>04 Inspection</strong>
          <span className="tiny dim">Every reviewer must pass. Intake flags the areas a change touches; a reviewer with an area joins only then.</span>
        </span>
        {line.review.map((r, i) => (
          <ReviewerRow
            key={i}
            view={view}
            reviewer={r}
            open={open === `r${i}`}
            onOpen={() => toggle(`r${i}`)}
            onChange={(next) => setReviewer(i, next)}
            onRemove={() => onChange({ ...line, review: line.review.filter((_, k) => k !== i) })}
          />
        ))}
        <button
          type="button"
          className="btn-line fx-add-reviewer"
          onClick={() => {
            onChange({ ...line, review: [...line.review, newReviewer(line, view)] });
            setOpen(`r${line.review.length}`);
          }}
        >
          <Stroke d={ICON.plus} size={13} width={2.4} />
          Add a reviewer
        </button>
      </div>
      {STATIONS.slice(3).map(station)}
    </div>
  );
}
