import { useEffect, useState, type ReactNode } from "react";
import { ICON, Stroke } from "../../shared/ui/Icons";
import { Select } from "../../shared/ui/Select";
import { AGENT_CHOICES, useModels } from "../models/useModels";
import { Seg } from "../settings/controls";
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
} from "./bots";

const LINE_FIELDS = [
  { key: "hired", label: "When hired" },
  { key: "fired", label: "When fired" },
  { key: "rehired", label: "When rehired" },
] as const satisfies readonly { key: keyof Bot["lines"]; label: string }[];

/** Making a bot or changing one, all on one screen: name, look, then who it is and what it runs on. */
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
  const set = (patch: Partial<Bot>) => setBot((b) => ({ ...b, ...patch }));
  const setLook = (look: BotLook) => set({ look });
  const ready = finishBot(bot);
  const name = bot.name.trim();
  return (
    <div className="bb">
      <header className="bb-head">
        <BotPortrait look={bot.look} size={40} />
        <span className="col grow">
          <span className="disp it bb-title">
            {isNew ? "Build a bot" : `Edit ${initial.name}`}
          </span>
          <span className="small dim">
            Name, look and personality on one screen.{" "}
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

        <div className="bb-start">
          {isNew && (
            <>
              <span className="bb-label">Start from</span>
              {BOT_TEMPLATES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className={`bb-template${bot.from === t.id ? " on" : ""}`}
                  title={t.line}
                  aria-pressed={bot.from === t.id}
                  onClick={() => setBot(withTemplate(bot, t))}
                >
                  <BotPortrait look={t.look} size={28} />
                  {shortName(t.name)}
                </button>
              ))}
            </>
          )}
          <button
            type="button"
            className="pg-btn"
            onClick={() => setLook(shuffleLook())}
          >
            <Stroke d={ICON.shuffle} size={13} />
            Shuffle look
          </button>
        </div>

        <div className="bb-cols">
          <div className="col gap10">
            <RageStage look={bot.look} />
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
          </div>

          <div className="col gap16 minw0">
            <Block label="Strength">
              <div className="bb-tags" role="radiogroup" aria-label="Strength">
                {TAGS.map((t) => (
                  <button
                    key={t}
                    type="button"
                    role="radio"
                    aria-checked={bot.tag === t}
                    className={`bb-tag${bot.tag === t ? " on" : ""}`}
                    style={{ "--tag": TAG_COLOR[t] } as React.CSSProperties}
                    onClick={() => set({ tag: t })}
                  >
                    <b>{t}</b>
                    <span className="tiny">{TAG_LINE[t]}</span>
                  </button>
                ))}
              </div>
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
            <Block label="Agent">
              <AgentPick bot={bot} onChange={set} />
            </Block>
            <Block label="Lines" hint="What they say. In their voice.">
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
            </Block>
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
      <BotPortrait look={look} raging={raging} size={260} />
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

function AgentPick({
  bot,
  onChange,
}: {
  bot: Bot;
  onChange: (patch: Partial<Bot>) => void;
}) {
  const models = useModels(bot.provider);
  return (
    <div className="row gap10 wrap">
      <Seg
        label="Agent"
        value={bot.provider}
        options={AGENT_CHOICES}
        onPick={(provider) => onChange({ provider, model: "" })}
      />
      <Select
        label="Model"
        value={bot.model}
        options={[
          { value: "", name: "Default model" },
          ...models.map((m) => ({ value: m.id, name: m.name })),
        ]}
        onChange={(model) => onChange({ model })}
      />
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
