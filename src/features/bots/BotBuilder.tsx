import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Effort } from "../../shared/types";
import { AgentLogo, ICON, PROVIDERS, Stroke } from "../../shared/ui/Icons";
import { useClickAway } from "../../shared/ui/useClickAway";
import { EFFORTS, type ModelChoice } from "../models/models";
import { ModelPicker } from "../models/ModelPicker";
import { allChoices } from "../models/picker";
import { ASK, useAgentModels } from "../models/useAgentModels";
import { BotPortrait } from "./BotPortrait";
import {
  BOT_TEMPLATES,
  finishBot,
  LINE_MAX,
  LOOK_PARTS,
  NAME_MAX,
  PAINTS,
  PERSONALITY_MAX,
  randomName,
  shortName,
  shuffleLook,
  stepPart,
  TAG_COLOR,
  TAG_LINE,
  TAGS,
  withTemplate,
  type Bot,
  type BotLook,
  type BotTag,
} from "./bots";
import { customised, pickName, strengthLabel, withStrength } from "./strength";

const LINE_FIELDS = [
  { key: "hired", label: "When hired" },
  { key: "fired", label: "When fired" },
  { key: "rehired", label: "When rehired" },
] as const satisfies readonly { key: keyof Bot["lines"]; label: string }[];

/**
 * Making a bot or changing one, all on one screen: who it is first (name, tagline, a template),
 * then its face beside how it works (strength, agent, model and reasoning, personality). The look's
 * parts and its lines fold away until asked for.
 */
export function BotBuilder({
  initial,
  isNew,
  onCancel,
  onSave,
}: {
  initial: Bot;
  isNew: boolean;
  onCancel: () => void;
  onSave: (bot: Bot) => void;
}) {
  const [bot, setBot] = useState(initial);
  const [lookOpen, setLookOpen] = useState(false);
  const codex = useAgentModels(ASK.codex);
  const claude = useAgentModels(ASK.claude);
  const choices = useMemo(() => allChoices(codex.models, claude.models), [codex.models, claude.models]);
  const set = (patch: Partial<Bot>) => setBot((b) => ({ ...b, ...patch }));
  const setLook = (look: BotLook) => set({ look });
  const ready = finishBot(bot);
  const name = bot.name.trim();
  return (
    <div className="bb">
      <header className="bb-head">
        <span className="col grow">
          <span className="disp it bb-title">
            {isNew ? "Build a bot" : `Edit ${initial.name}`}
          </span>
          <span className="small dim">
            Who they are, how they work, what they look like.{" "}
            {isNew ? "Hire when it feels right." : "Save when it's right."}
          </span>
        </span>
        <button
          type="button"
          className="icon-btn"
          aria-label="Back to the Break Room"
          title="Back to the Break Room"
          onClick={onCancel}
        >
          <Stroke d={ICON.close} size={14} />
        </button>
      </header>

      <div className="bb-body scrolly">
        <div className="bb-name-row">
          <input
            className="field disp it bb-name"
            aria-label="Name"
            data-autofocus
            value={bot.name}
            maxLength={NAME_MAX}
            placeholder="Name your bot"
            onChange={(e) => set({ name: e.target.value })}
          />
          <button
            type="button"
            className="icon-btn bb-dice"
            aria-label="Random name"
            title="Random name"
            onClick={() => set({ name: randomName(name) })}
          >
            <Stroke d={ICON.shuffle} size={16} />
          </button>
        </div>
        <input
          className="field bb-tagline"
          aria-label="Tagline"
          value={bot.line}
          maxLength={LINE_MAX}
          placeholder="One line about them. Says 'per my last email' a lot."
          onChange={(e) => set({ line: e.target.value })}
        />

        {isNew && (
          <div className="bb-start">
            <span className="bb-label">Start from</span>
            {BOT_TEMPLATES.map((t) => (
              <button
                key={t.id}
                type="button"
                className={`bb-template${bot.from === t.id ? " on" : ""}`}
                title={t.line}
                aria-pressed={bot.from === t.id}
                onClick={() => setBot(withStrength(withTemplate(bot, t), t.tag, choices))}
              >
                <BotPortrait look={t.look} size={28} />
                {shortName(t.name)}
              </button>
            ))}
          </div>
        )}

        <div className="bb-cols">
          <div className="col gap8">
            <RageStage look={bot.look} />
            <div className="row gap6 bb-look-btns">
              <button type="button" className="pg-btn grow" onClick={() => setLook(shuffleLook())}>
                <Stroke d={ICON.shuffle} size={13} />
                Shuffle look
              </button>
              <button
                type="button"
                className={`pg-btn grow bb-fold${lookOpen ? " open" : ""}`}
                aria-expanded={lookOpen}
                onClick={() => setLookOpen(!lookOpen)}
              >
                Change the look
                <Stroke d={ICON.down} size={11} width={2.6} />
              </button>
            </div>
            {lookOpen && (
              <div className="bb-parts">
                {LOOK_PARTS.map((part) => (
                  <PartStepper
                    key={part.key}
                    label={part.label}
                    value={bot.look[part.key]}
                    options={part.options}
                    onStep={(by) => setLook(stepPart(bot.look, part, by))}
                  />
                ))}
                <div className="bb-part">
                  <span className="bb-part-label">Paint</span>
                  <div className="row gap6 wrap">
                    {PAINTS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        className={`paint-dot${bot.look.paint === c ? " on" : ""}`}
                        style={{ background: c }}
                        aria-label={`Paint ${c}`}
                        aria-pressed={bot.look.paint === c}
                        onClick={() => setLook({ ...bot.look, paint: c })}
                      />
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="col gap16 minw0">
            <Block label="Strength" hint="Sets the model and reasoning, and how they work.">
              <StrengthPick bot={bot} choices={choices} onPick={(tag) => setBot(withStrength(bot, tag, choices))} />
            </Block>
            <Block label="Agent · model · reasoning">
              <AgentPick bot={bot} choices={choices} onChange={set} />
            </Block>
            <Block
              label="Personality"
              hint="The agent follows this. It changes how they talk, not how well they work."
            >
              <textarea
                className="field bb-personality"
                rows={4}
                maxLength={PERSONALITY_MAX}
                value={bot.personality}
                placeholder="You're Gary. Passive-aggressive, extremely organised, ends every reply with a summary nobody asked for."
                onChange={(e) => set({ personality: e.target.value })}
              />
            </Block>
            <Fold label="Their lines" hint="What they say when hired, fired and rehired.">
              <div className="bb-lines">
                {LINE_FIELDS.map((f) => (
                  <label key={f.key} className="bb-line">
                    <span className="small dim">{f.label}</span>
                    <input
                      className="field"
                      value={bot.lines[f.key]}
                      maxLength={LINE_MAX}
                      onChange={(e) =>
                        set({
                          lines: { ...bot.lines, [f.key]: e.target.value },
                        })
                      }
                    />
                  </label>
                ))}
              </div>
            </Fold>
          </div>
        </div>
      </div>

      <footer className="bb-foot">
        <button type="button" className="link" onClick={onCancel}>
          Cancel
        </button>
        <span className="grow" />
        {!ready && (
          <span className="small dim2">
            Name your bot to {isNew ? "hire" : "save"} it
          </span>
        )}
        <button
          type="button"
          className="btn-hot"
          disabled={!ready}
          onClick={() => ready && onSave(ready)}
        >
          <Stroke d={isNew ? ICON.plus : ICON.tick} size={14} width={2.4} />
          {isNew ? `Hire ${name || "them"}` : "Save"}
        </button>
      </footer>
    </div>
  );
}

/**
 * The four strengths, each saying what it sets. The picked one says when the model or reasoning
 * no longer match it; picking it again puts them back.
 */
function StrengthPick({ bot, choices, onPick }: { bot: Bot; choices: readonly ModelChoice[]; onPick: (tag: BotTag) => void }) {
  const changed = customised(bot, choices);
  return (
    <div className="bb-tags" role="radiogroup" aria-label="Strength">
      {TAGS.map((t) => {
        const on = bot.tag === t;
        const sets = strengthLabel(t, bot.provider, choices);
        return (
          <button
            key={t}
            type="button"
            role="radio"
            aria-checked={on}
            className={`bb-tag${on ? " on" : ""}`}
            style={{ "--tag": TAG_COLOR[t] } as React.CSSProperties}
            title={on && changed ? `${TAG_LINE[t]} You've changed the model or reasoning; pick ${t} again to go back to ${sets}.` : TAG_LINE[t]}
            onClick={() => onPick(t)}
          >
            <span className="bb-tag-name">
              <b>{t}</b>
              {on && changed && <span className="bb-custom">Customised</span>}
            </span>
            <span className="tiny">{sets}</span>
          </button>
        );
      })}
    </div>
  );
}

const effortName = (effort: Effort | undefined) => EFFORTS.find((e) => e.id === effort)?.name ?? "Default";

/** The same agent, model and reasoning picker as the message box, opening under its chip. */
function AgentPick({ bot, choices, onChange }: { bot: Bot; choices: readonly ModelChoice[]; onChange: (patch: Partial<Bot>) => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useClickAway(open, box, () => setOpen(false));
  const label = bot.random ? "Random model · random reasoning" : `${pickName(bot, bot.provider, choices)} · ${effortName(bot.effort)} reasoning`;
  return (
    <div ref={box} className="bb-model">
      <button type="button" className="bb-model-chip" aria-expanded={open} title="Agent, model and reasoning" onClick={() => setOpen(!open)}>
        <AgentLogo provider={bot.provider} size={14} />
        <span className="strong">{PROVIDERS[bot.provider].label}</span>
        <span className="dim2">·</span>
        {label}
        <Stroke d={open ? ICON.up : ICON.down} size={10} width={2.5} />
      </button>
      {open && (
        <ModelPicker
          project={bot}
          busy={false}
          // Picking by hand ends a Chaotic bot's rolls: it runs on what was picked.
          onPick={(provider, model) => onChange({ provider, model, random: undefined })}
          onEffort={(effort) => onChange({ effort, random: undefined })}
          onClose={() => setOpen(false)}
        />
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
      <span className="bb-part-value">{value}</span>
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

function Block({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <section className="col gap8" aria-label={label}>
      <span className="row gap8">
        <span className="bb-label">{label}</span>
        {hint && <span className="tiny dim">{hint}</span>}
      </span>
      {children}
    </section>
  );
}
