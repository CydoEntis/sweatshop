import { useEffect, useState } from "react";
import { compactNumber } from "../../shared/format";
import { ICON, Stroke } from "../../shared/ui/Icons";
import { Select } from "../../shared/ui/Select";
import { AGENT_CHOICES as AGENTS, useModels } from "../models/useModels";
import { Row, Seg, Switch } from "../settings/controls";
import { BRANCH_FIELDS, BUDGETS, CHECK_LIMITS, filled, FOOTER_FIELDS, MAX_JOBS, MAX_SEND_BACKS, type FormEdit } from "./setupForm";


/** A number picked with − and +, kept between `min` and `max`. */
function Stepper({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (n: number) => void }) {
  return (
    <span className="fx-stepper" role="group" aria-label={label}>
      <button type="button" aria-label={`Fewer: ${label}`} disabled={value <= min} onClick={() => onChange(value - 1)}>
        −
      </button>
      <span className="mono">{value}</span>
      <button type="button" aria-label={`More: ${label}`} disabled={value >= max} onClick={() => onChange(value + 1)}>
        +
      </button>
    </span>
  );
}

export function AgentSection({ form, set }: FormEdit) {
  const models = useModels(form.provider);
  return (
    <>
      <Row title="Agent" desc="Works every station: reads the ticket, plans, builds and reviews.">
        <Seg label="Agent" value={form.provider} options={AGENTS} onPick={(provider) => set({ provider, model: "" })} />
      </Row>
      <Row title="Model" desc="The agent's default unless you pick one.">
        <Select label="Model" value={form.model} options={[{ value: "", name: "Default model" }, ...models.map((m) => ({ value: m.id, name: m.name }))]} onChange={(model) => set({ model })} />
      </Row>
    </>
  );
}

/** The daily budget: a few quick picks, or any number typed in. 0 is no limit. */
function Budget({ daily, onDaily }: { daily: number; onDaily: (n: number) => void }) {
  const [typed, setTyped] = useState(String(daily || ""));
  useEffect(() => setTyped(String(daily || "")), [daily]);
  const commit = () => {
    const n = Number(typed.replace(/[^\d]/g, ""));
    if (Number.isFinite(n) && n !== daily) onDaily(n);
  };
  return (
    <span className="row gap6">
      {BUDGETS.map((b) => (
        <button key={b.value} type="button" className={`fx-chip-btn${daily === b.value ? " on" : ""}`} onClick={() => onDaily(b.value)}>
          {b.name}
        </button>
      ))}
      <input className="field mono fx-budget-field" aria-label="Daily token budget" inputMode="numeric" placeholder="No limit" value={typed} onChange={(e) => setTyped(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === "Enter" && commit()} />
    </span>
  );
}

/** Text chips: each with a remove button, and a field to add one. */
function Chips({ label, list, placeholder, onChange }: { label: string; list: string[]; placeholder: string; onChange: (list: string[]) => void }) {
  const [adding, setAdding] = useState("");
  const add = () => {
    const p = adding.trim();
    if (p && !list.includes(p)) onChange([...list, p]);
    setAdding("");
  };
  return (
    <>
      <div className="fx-chips">
        {list.map((p) => (
          <span key={p} className="fx-path mono">
            {p}
            <button type="button" title="Remove it" aria-label={`Remove ${p}`} onClick={() => onChange(list.filter((x) => x !== p))}>
              <Stroke d={ICON.close} size={11} width={2.4} />
            </button>
          </span>
        ))}
      </div>
      <div className="wz-add">
        <input className="field mono grow" aria-label={label} placeholder={placeholder} value={adding} onChange={(e) => setAdding(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} />
        <button type="button" className="pg-btn" disabled={!adding.trim()} onClick={add}>
          <Stroke d={ICON.plus} size={12} width={2.6} />
          Add
        </button>
      </div>
    </>
  );
}

export function LimitsSection({ form, set, daily, onDaily }: FormEdit & { daily: number; onDaily: (n: number) => void }) {
  return (
    <>
      <Row title="Jobs at once" desc={`How many tickets are on the line at the same time. 1 to ${MAX_JOBS}.`}>
        <Stepper label="Jobs at once" value={form.concurrency} min={1} max={MAX_JOBS} onChange={(concurrency) => set({ concurrency })} />
      </Row>
      <Row title="Daily token budget" desc={`For every factory together. The floor pauses itself when it hits this.${daily ? ` Now ${compactNumber(daily)}.` : ""}`}>
        <Budget daily={daily} onDaily={onDaily} />
      </Row>
      <Row title="Approve every plan" desc={form.pauseAll ? "Every plan waits for your OK before it's built." : "Only plans Intake rates high risk wait for you. The rest go straight to Assembly."}>
        <Switch on={form.pauseAll} label="Approve every plan" onChange={() => set({ pauseAll: !form.pauseAll })} />
      </Row>
      <Row title="Send back before asking you" desc={`How many times a failed check or review goes back to the crew before it lands in Waiting on you. 0 to ${MAX_SEND_BACKS}.`}>
        <Stepper label="Send back before asking you" value={form.roundCap} min={0} max={MAX_SEND_BACKS} onChange={(roundCap) => set({ roundCap })} />
      </Row>
      <div className="set-row fx-block">
        <span className="strong">Protected folders</span>
        <span className="small dim">The crew can read these but never change them. A change here stops the job and asks you.</span>
        <Chips label="Folder to protect" list={form.protectedPaths} placeholder="e.g. secrets/" onChange={(protectedPaths) => set({ protectedPaths })} />
      </div>
    </>
  );
}

export function CheckTimeRow({ form, set }: FormEdit) {
  return (
    <Row title="Check time limit" desc="Checks that run longer than this count as failed.">
      <Select label="Check time limit" value={form.checkTimeoutS} options={CHECK_LIMITS} onChange={(checkTimeoutS) => set({ checkTimeoutS })} />
    </Row>
  );
}

/** A template field with its fill-ins as chips that insert themselves, and what it comes out as. */
function Template({ title, desc, value, fields, multi, placeholder, onChange }: { title: string; desc: string; value: string; fields: readonly string[]; multi?: boolean; placeholder: string; onChange: (v: string) => void }) {
  const props = { className: `field mono${multi ? " fx-template-text" : ""}`, "aria-label": title, placeholder, value, onChange: (e: { target: { value: string } }) => onChange(e.target.value) };
  return (
    <div className="set-row fx-block">
      <span className="strong">{title}</span>
      <span className="small dim">{desc}</span>
      {multi ? <textarea {...props} /> : <input {...props} />}
      <span className="row gap6 fx-fill">
        <span className="tiny dim">Fill-ins</span>
        {fields.map((f) => (
          <button key={f} type="button" className="fx-chip-btn mono" onClick={() => onChange(`${value}{${f}}`)}>
            {`{${f}}`}
          </button>
        ))}
      </span>
      {value.trim() && (
        <span className="tiny dim">
          Example: <span className="mono fx-example">{filled(value)}</span>
        </span>
      )}
    </div>
  );
}

export function PullsSection({ form, set }: FormEdit) {
  return (
    <>
      <Template title="Branch names" desc="Each job's branch. It needs {id} or {key} so no two tickets share one." value={form.branch} fields={BRANCH_FIELDS} placeholder="factory/{id}-{slug}" onChange={(branch) => set({ branch })} />
      <Template title="Pull request footer" desc="Added to the end of every pull request." value={form.prFooter} fields={FOOTER_FIELDS} multi placeholder="Closes {key}" onChange={(prFooter) => set({ prFooter })} />
      <Row title="Always drafts" desc="The factory only opens draft pull requests. You review them and you merge.">
        <Switch on label="Always drafts" disabled onChange={() => undefined} />
      </Row>
    </>
  );
}
