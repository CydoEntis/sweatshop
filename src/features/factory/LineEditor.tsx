import { Fragment, useState } from "react";
import type { Line, LineReviewer, LineView, Pick } from "../../shared/api";
import { ICON, Stroke } from "../../shared/ui/Icons";
import { Select } from "../../shared/ui/Select";
import { builtInText, CODE_REVIEWER, flaggedAreas, LINE, newReviewer, plainName, REVIEWER_BUILT_INS, shownText, STATIONS, workedBy, type TileKey } from "./lineEdit";

type Kind = Pick["kind"];
const KINDS: { kind: Kind; name: string; desc: string }[] = [
  { kind: "builtIn", name: "Built-in", desc: "Sweatshop's own instructions" },
  { kind: "custom", name: "Your instructions", desc: "You write what it should do" },
  { kind: "repo", name: "Agent file", desc: "Use a file from the repo" },
];

/**
 * Who works one station or reviewer: Sweatshop's built-in agent, instructions written here, or one
 * of the repo's agent files. `builtIns` lists the built-ins it may use; the first is its own.
 */
function WorkedBy({ view, pick, builtIns, onPick }: { view: LineView; pick: Pick; builtIns: readonly { name: string; label: string }[]; onPick: (p: Pick) => void }) {
  const [reading, setReading] = useState(false);
  const ownBuiltIn = pick.kind === "builtIn" ? pick.name : builtIns[0]!.name;
  const switchTo = (kind: Kind) => {
    if (kind === pick.kind) return;
    if (kind === "builtIn") onPick({ kind, name: builtIns[0]!.name });
    else if (kind === "custom") onPick({ kind, text: shownText(view, pick) ?? builtInText(view, builtIns[0]!.name) });
    else if (view.repoAgents[0]) onPick({ kind, name: view.repoAgents[0] });
  };
  return (
    <>
      <h4 className="fx-ed-label">Worked by</h4>
      <div className="fx-by" role="radiogroup" aria-label="Worked by">
        {KINDS.map((k) => {
          const none = k.kind === "repo" && view.repoAgents.length === 0;
          return (
            <button key={k.kind} type="button" role="radio" aria-checked={pick.kind === k.kind} disabled={none} title={none ? "The repo has no agent files in .claude/agents/" : undefined} className={`fx-by-opt${pick.kind === k.kind ? " on" : ""}`} onClick={() => switchTo(k.kind)}>
              <span className="wz-radio" />
              <span className="col">
                <b>{k.name}</b>
                <span className="small dim">{none ? "No agent files in the repo yet" : k.desc}</span>
              </span>
            </button>
          );
        })}
      </div>
      {pick.kind === "builtIn" && (
        <div className="fx-by-body">
          {builtIns.length > 1 && (
            <Select label="Which built-in" value={ownBuiltIn} options={builtIns.map((b) => ({ value: b.name, name: `Sweatshop's ${b.label}` }))} onChange={(name) => onPick({ kind: "builtIn", name })} />
          )}
          <button type="button" className="fx-by-read" aria-expanded={reading} onClick={() => setReading(!reading)}>
            <Stroke d={ICON.eye} size={13} width={2.2} />
            {reading ? "Hide Sweatshop's instructions" : "Read Sweatshop's instructions"}
          </button>
          {reading && <pre className="mono fx-by-text">{builtInText(view, ownBuiltIn)}</pre>}
        </div>
      )}
      {pick.kind === "custom" && <textarea className="field mono fx-by-write" aria-label="Your instructions" value={pick.text} spellCheck={false} onChange={(e) => onPick({ kind: "custom", text: e.target.value })} />}
      {pick.kind === "repo" && (
        <div className="fx-by-body">
          <Select label="Agent file" value={pick.name} options={view.repoAgents.map((name) => ({ value: name, name: `.claude/agents/${name}.md` }))} onChange={(name) => onPick({ kind: "repo", name })} />
        </div>
      )}
    </>
  );
}

function ReviewerRow({ view, reviewer, open, onOpen, onChange, onRemove }: { view: LineView; reviewer: LineReviewer; open: boolean; onOpen: () => void; onChange: (r: LineReviewer) => void; onRemove: () => void }) {
  const always = reviewer.name === CODE_REVIEWER && reviewer.when === null;
  const by = reviewer.pick.kind === "repo" ? `Agent file · .claude/agents/${reviewer.pick.name}.md` : workedBy(reviewer.pick);
  return (
    <div className={`fx-rev${open ? " open" : ""}`}>
      <div className="fx-rev-row">
        <button type="button" className="fx-rev-main" aria-expanded={open} onClick={onOpen}>
          <span className="mono strong fx-rev-name">{reviewer.name}</span>
          <span className={always ? "fx-rev-always" : "fx-rev-when"}>{always ? "Always runs" : reviewer.when ? `Joins when Intake flags ${reviewer.when}` : "Joins on every change"}</span>
          <span className="small dim ellipsis">{by}</span>
        </button>
        {always ? (
          <span className="fx-rev-lock" title="The code reviewer always runs">
            <Stroke d={ICON.lock} size={13} width={2} />
          </span>
        ) : (
          <button type="button" className="icon-btn" title={`Remove the ${reviewer.name} reviewer`} aria-label={`Remove the ${reviewer.name} reviewer`} onClick={onRemove}>
            <Stroke d={ICON.close} size={12} width={2.4} />
          </button>
        )}
      </div>
      {open && (
        <div className="fx-rev-edit">
          {!always && (
            <div className="wz-fields">
              <label className="wz-field">
                <span className="small strong">Name</span>
                <input className="field mono" value={reviewer.name} onChange={(e) => onChange({ ...reviewer, name: e.target.value.toLowerCase() })} />
              </label>
              <label className="wz-field">
                <span className="small strong">Joins when Intake flags</span>
                <input className="field mono" placeholder="every change" value={reviewer.when ?? ""} onChange={(e) => onChange({ ...reviewer, when: e.target.value.trim().toLowerCase() || null })} />
              </label>
            </div>
          )}
          <WorkedBy view={view} pick={reviewer.pick} builtIns={REVIEWER_BUILT_INS} onPick={(pick) => onChange({ ...reviewer, pick })} />
        </div>
      )}
    </div>
  );
}

function AddReviewer({ line, onAdd }: { line: Line; onAdd: (r: LineReviewer) => void }) {
  const [name, setName] = useState("");
  const [when, setWhen] = useState("");
  const clean = name.trim().toLowerCase();
  const area = when.trim().toLowerCase() || clean;
  const taken = line.review.some((r) => r.name === clean);
  const ok = plainName(clean) && plainName(area) && !taken;
  const add = () => {
    if (!ok) return;
    onAdd(newReviewer(line, clean, area));
    setName("");
    setWhen("");
  };
  return (
    <div className="fx-rev-add">
      <input className="field mono grow" aria-label="New reviewer name" placeholder="New reviewer, e.g. performance" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} />
      <input className="field mono fx-rev-area" aria-label="Joins when Intake flags" placeholder={`when flagged ${clean || "…"}`} value={when} onChange={(e) => setWhen(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} />
      <button type="button" className="pg-btn" disabled={!ok} title={taken ? "A reviewer has that name" : undefined} onClick={add}>
        <Stroke d={ICON.plus} size={12} width={2.6} />
        Add
      </button>
    </div>
  );
}

/** The five stations as tiles in line order; clicking one opens who works it underneath. `start` is the one open first. */
export function LineEditor({ view, line, start = "intake", onChange }: { view: LineView; line: Line; start?: TileKey; onChange: (line: Line) => void }) {
  const [on, setOn] = useState<TileKey>(start);
  const [openRev, setOpenRev] = useState<number>();
  const station = STATIONS.find((s) => s.key === on);
  const tile = LINE.find((t) => t.key === on) ?? LINE[0];
  const areas = flaggedAreas(line);
  const foot = (key: TileKey) => {
    if (key === "review") return { by: "Built-in", yours: false, extra: `${line.review.length} reviewer${line.review.length === 1 ? "" : "s"}` };
    const pick = line[key];
    const extra = key === "intake" && areas.length ? `${areas.length} area${areas.length === 1 ? "" : "s"} it can flag` : "";
    return { by: workedBy(pick), yours: pick.kind !== "builtIn", extra };
  };
  return (
    <div className="fx-line">
      <div className="fx-tiles" role="tablist" aria-label="Stations">
        {LINE.map((t, i) => {
          const f = foot(t.key);
          return (
            <Fragment key={t.key}>
              {i > 0 && (
                <span className="fx-arrow" aria-hidden>
                  <Stroke d="M5 12h14M13 6l6 6-6 6" size={12} width={2.2} />
                </span>
              )}
              <button type="button" role="tab" aria-selected={on === t.key} className={`fx-tile${on === t.key ? " on" : ""}`} onClick={() => setOn(t.key)}>
                <span className="row gap8">
                  <span className="fx-tile-n mono">{t.n}</span>
                  <b>{t.name}</b>
                </span>
                <span className="tiny dim fx-tile-does">{t.does}</span>
                <span className={`tiny strong fx-tile-by${f.yours ? " yours" : ""}`}>{f.by}</span>
                {f.extra && <span className="tiny dim">{f.extra}</span>}
              </button>
            </Fragment>
          );
        })}
      </div>
      <section className="fx-panel" role="tabpanel" aria-label={tile.name}>
        <h3 className="fx-panel-h">
          <span className="mono tiny fx-panel-n">STATION {tile.n}</span>
          <span className="disp it">{tile.name}</span>
        </h3>
        <p className="small dim">{tile.does}</p>
        {station && <WorkedBy key={station.key} view={view} pick={line[station.key]} builtIns={[{ name: station.builtIn, label: "own" }]} onPick={(pick) => onChange({ ...line, [station.key]: pick })} />}
        {on === "intake" && (
          <>
            <h4 className="fx-ed-label">Areas Intake can flag</h4>
            <p className="tiny dim">A flagged area brings its reviewer into Review. Add a reviewer there to add an area.</p>
            <div className="fx-chips">
              {areas.map((a) => (
                <span key={a} className="fx-path mono">
                  {a}
                </span>
              ))}
              {areas.length === 0 && <span className="small dim">None yet: only the code reviewer runs.</span>}
            </div>
          </>
        )}
        {on === "review" && (
          <>
            <p className="small dim">Each reviewer reads the change and passes it or sends it back with notes. It moves on only when every reviewer passes it.</p>
            <h4 className="fx-ed-label">Reviewers</h4>
            <div className="fx-revs">
              {line.review.map((r, i) => (
                <ReviewerRow
                  key={i}
                  view={view}
                  reviewer={r}
                  open={openRev === i}
                  onOpen={() => setOpenRev(openRev === i ? undefined : i)}
                  onChange={(next) => onChange({ ...line, review: line.review.map((x, k) => (k === i ? next : x)) })}
                  onRemove={() => {
                    setOpenRev(undefined);
                    onChange({ ...line, review: line.review.filter((_, k) => k !== i) });
                  }}
                />
              ))}
              <AddReviewer line={line} onAdd={(r) => onChange({ ...line, review: [...line.review, r] })} />
            </div>
          </>
        )}
      </section>
    </div>
  );
}
