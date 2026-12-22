import { useEffect, useState, type ReactNode } from "react";
import { ICON, Stroke } from "../../shared/ui/Icons";
import { useDismiss } from "../../shared/ui/useClickAway";
import { BotPortrait } from "./BotPortrait";
import { BotProps, useChoices } from "./BotProps";
import { botModelName } from "./botModel";
import { InstructionsEditor } from "./InstructionsEditor";
import { BOT_TEMPLATES, finishBot, LINE_MAX, LOOK_PARTS, NAME_MAX, PAINTS, randomName, shortName, shuffleLook, stepPart, withBlank, withTemplate, type Bot, type BotLook } from "./bots";

const LINE_FIELDS = [
  { key: "hired", label: "When hired" },
  { key: "fired", label: "When fired" },
  { key: "rehired", label: "When rehired" },
] as const satisfies readonly { key: keyof Bot["lines"]; label: string }[];

/**
 * Making a bot or changing one: the face on the left, always open, and on the right who they are
 * like a Linear issue (name, tagline, agent, model and reasoning) above their instructions. A
 * template copies in and links back to nothing.
 */
export function BotBuilder({ initial, isNew, onCancel, onSave }: { initial: Bot; isNew: boolean; onCancel: () => void; onSave: (bot: Bot) => void }) {
  const [bot, setBot] = useState(initial);
  const set = (patch: Partial<Bot>) => setBot((b) => ({ ...b, ...patch }));
  const setLook = (look: BotLook) => set({ look });
  const ready = finishBot(bot);
  const name = bot.name.trim();
  return (
    <div className="bb">
      <header className="bb-head">
        <span className="col grow">
          <span className="disp it bb-title">{isNew ? "Build a bot" : `Edit ${initial.name}`}</span>
          <span className="small dim">{isNew ? "Start from a template or blank. Look on the left, instructions on the right." : "Their look, who they are and what they're told."}</span>
        </span>
        <button type="button" className="icon-btn" aria-label="Back to the Break Room" title="Back to the Break Room" onClick={onCancel}>
          <Stroke d={ICON.close} size={14} />
        </button>
      </header>

      <div className="bb-body scrolly">
        <div className="bb-cols">
          <div className="col gap8">
            <RageStage look={bot.look} />
            <div className="row gap6">
              <span className="bb-label grow">Look</span>
              <button type="button" className="pg-btn" onClick={() => setLook(shuffleLook())}>
                <Stroke d={ICON.shuffle} size={13} />
                Shuffle
              </button>
            </div>
            <div className="row gap6 wrap bb-paints">
              {PAINTS.map((c) => (
                <button key={c} type="button" className={`paint-dot${bot.look.paint === c ? " on" : ""}`} style={{ background: c }} aria-label={`Paint ${c}`} aria-pressed={bot.look.paint === c} onClick={() => setLook({ ...bot.look, paint: c })} />
              ))}
            </div>
            <div className="bb-parts">
              {LOOK_PARTS.map((part) => (
                <PartStepper key={part.key} label={part.label} value={bot.look[part.key]} options={part.options} onStep={(by) => setLook(stepPart(bot.look, part, by))} />
              ))}
            </div>
            <Fold label="Lines" hint="In Sweatshop only">
              <div className="bb-lines">
                {LINE_FIELDS.map((f) => (
                  <label key={f.key} className="col gap2">
                    <span className="small dim">{f.label}</span>
                    <input className="field" value={bot.lines[f.key]} maxLength={LINE_MAX} onChange={(e) => set({ lines: { ...bot.lines, [f.key]: e.target.value } })} />
                  </label>
                ))}
              </div>
            </Fold>
          </div>

          <div className="col gap12 minw0 bb-issue">
            {isNew && <StartFrom bot={bot} onPick={(template) => setBot(template ? withTemplate(bot, template) : withBlank(bot))} />}
            <div className="bb-name-row">
              <input className="bb-name" aria-label="Name" data-autofocus value={bot.name} maxLength={NAME_MAX} placeholder="Name your bot" onChange={(e) => set({ name: e.target.value })} />
              <button type="button" className="icon-btn bb-dice" aria-label="Random name" title="Random name" onClick={() => set({ name: randomName(name) })}>
                <Stroke d={ICON.shuffle} size={16} />
              </button>
            </div>
            <input className="bb-tagline" aria-label="Tagline" value={bot.line} maxLength={LINE_MAX} placeholder="One line about them. Says 'per my last email' a lot." onChange={(e) => set({ line: e.target.value })} />
            <BotProps bot={bot} onChange={set} />
            <InstructionsEditor value={bot.instructions} onChange={(instructions) => set({ instructions })} />
          </div>
        </div>
      </div>

      <footer className="bb-foot">
        <button type="button" className="link" onClick={onCancel}>
          Cancel
        </button>
        <span className="grow" />
        {!ready && <span className="small dim2">Name your bot to {isNew ? "hire" : "save"} it</span>}
        <button type="button" className="btn-hot" disabled={!ready} onClick={() => ready && onSave(ready)}>
          <Stroke d={isNew ? ICON.plus : ICON.tick} size={14} width={2.4} />
          {isNew ? `Hire ${name || "them"}` : "Save"}
        </button>
      </footer>
    </div>
  );
}

/** The "Start from" pill: Blank and the starter bots, each with its face, one-liner and model. */
function StartFrom({ bot, onPick }: { bot: Bot; onPick: (template?: Bot) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useDismiss<HTMLDivElement>(open, () => setOpen(false));
  const choices = useChoices();
  const from = BOT_TEMPLATES.find((t) => t.id === bot.from);
  const choose = (template?: Bot) => {
    setOpen(false);
    onPick(template);
  };
  return (
    <div ref={ref} className="bb-from">
      <button type="button" className="bp-pill" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen(!open)}>
        {from && <BotPortrait look={from.look} size={20} />}
        <span className="dim">Start from</span> <b>{from ? shortName(from.name) : "Blank"}</b>
        <Stroke d={ICON.down} size={10} width={2.5} />
      </button>
      {open && (
        <div className="bp-list pop-menu bb-gallery scrolly" role="listbox" aria-label="Start from">
          <button type="button" role="option" aria-selected={!from} className={`bp-opt${from ? "" : " on"}`} onClick={() => choose()}>
            <span className="bb-blank">
              <Stroke d={ICON.plus} size={14} />
            </span>
            <span className="col grow minw0">
              <b>Blank bot</b>
              <span className="tiny dim">Your own look, words and instructions</span>
            </span>
          </button>
          {BOT_TEMPLATES.map((t) => (
            <button key={t.id} type="button" role="option" aria-selected={from?.id === t.id} className={`bp-opt${from?.id === t.id ? " on" : ""}`} onClick={() => choose(t)}>
              <BotPortrait look={t.look} size={32} />
              <span className="col grow minw0">
                <b>{t.name}</b>
                <span className="tiny dim ellipsis">{t.line}</span>
              </span>
              <span className="tiny dim2">{botModelName(t, choices)}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** A section that stays shut until the boss opens it. */
function Fold({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="col gap8" aria-label={label}>
      <button type="button" className={`bb-fold-head${open ? " open" : ""}`} aria-expanded={open} onClick={() => setOpen(!open)}>
        <Stroke d={ICON.chevron} size={11} width={2.6} />
        <span className="bb-label">{label}</span>
        {hint && <span className="tiny dim">{hint}</span>}
      </button>
      {open && children}
    </section>
  );
}

/** The portrait, raging while hovered or held, or toggled with Space when focused. */
function RageStage({ look }: { look: BotLook }) {
  const [hover, setHover] = useState(false);
  const [held, setHeld] = useState(false);
  const [toggled, setToggled] = useState(false);
  const raging = hover || held || toggled;
  useEffect(() => {
    if (!held) return;
    const up = () => setHeld(false);
    window.addEventListener("pointerup", up);
    return () => window.removeEventListener("pointerup", up);
  }, [held]);
  return (
    <div
      className={`bb-stage${raging ? " raging" : ""}`}
      role="button"
      tabIndex={0}
      aria-pressed={raging}
      aria-label="Portrait: hover, hold or press Space to see them rage"
      onPointerEnter={() => setHover(true)}
      onPointerLeave={() => setHover(false)}
      onPointerDown={() => setHeld(true)}
      onKeyDown={(e) => {
        if (e.key !== " ") return;
        e.preventDefault();
        setToggled((t) => !t);
      }}
    >
      <BotPortrait look={look} raging={raging} size={190} />
      <span className="bb-stage-label">
        {raging ? "Raging" : "Hold to see them rage"}
      </span>
    </div>
  );
}

function PartStepper({
  label,
  value,
  options,
  onStep,
}: {
  label: string;
  value: string;
  options: readonly string[];
  onStep: (by: 1 | -1) => void;
}) {
  const at = options.indexOf(value) + 1;
  return (
    <div className="bb-part" role="group" aria-label={label}>
      <span className="bb-part-label">{label}</span>
      <button
        type="button"
        className="bb-arrow"
        aria-label={`Previous ${label.toLowerCase()}`}
        onClick={() => onStep(-1)}
      >
        <Stroke d={ICON.left} size={13} width={2.4} />
      </button>
      <span className="bb-part-value" title={value}>{value}</span>
      <span className="bb-part-count mono">
        {at} / {options.length}
      </span>
      <button
        type="button"
        className="bb-arrow"
        aria-label={`Next ${label.toLowerCase()}`}
        onClick={() => onStep(1)}
      >
        <Stroke d={ICON.chevron} size={13} width={2.4} />
      </button>
    </div>
  );
}
