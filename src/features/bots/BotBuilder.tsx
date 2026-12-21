import { useState, type ReactNode } from "react";
import { BOT_TEMPLATES, EYES, finishBot, fromTemplate, HEADS, HOLDING, LINE_MAX, MOUTHS, NAME_MAX, PAINTS, PERSONALITY_MAX, shuffleLook, TAG_COLOR, TAGS, TOPS, WEAR, type Bot, type BotLook } from "./bots";
import { CLAUDE_MODELS } from "../models/models";
import { BotPortrait } from "./BotPortrait";
import { AgentLogo, PROVIDERS } from "../../shared/ui/Icons";
import type { Provider } from "../../shared/types";

type Step = "look" | "personality";

const PARTS: { key: keyof Omit<BotLook, "paint">; label: string; options: readonly string[] }[] = [
  { key: "head", label: "Head", options: HEADS },
  { key: "eyes", label: "Eyes", options: EYES },
  { key: "mouth", label: "Mouth", options: MOUTHS },
  { key: "top", label: "Up top", options: TOPS },
  { key: "holding", label: "Holding", options: HOLDING },
  { key: "wear", label: "Wear and tear", options: WEAR },
];

const AGENTS: readonly Provider[] = ["claude", "codex"];

/** Making a bot or changing one: its look first, then who it is and what it runs on. */
export function BotBuilder({ initial, isNew, onCancel, onSave }: { initial: Bot; isNew: boolean; onCancel: () => void; onSave: (bot: Bot) => void }) {
  const [bot, setBot] = useState(initial);
  const [step, setStep] = useState<Step>("look");
  const [raging, setRaging] = useState(false);
  const look = (patch: Partial<BotLook>) => setBot({ ...bot, look: { ...bot.look, ...patch } });
  const ready = finishBot(bot);
  return (
    <div className="builder">
      <div className="hall-head">
        <span className="disp it hall-title">{isNew ? "Build a bot" : `Edit ${initial.name}`}</span>
        <span className="grow" />
        <button type="button" className="close" aria-label="Back to the hall" onClick={onCancel}>
          ×
        </button>
      </div>
      {isNew && <Templates picked={bot.from} onPick={(t) => setBot(fromTemplate(t, bot.id))} />}
      <div className="builder-cols">
        <Preview bot={bot} raging={raging} onRaging={setRaging} onShuffle={() => look(shuffleLook())} />
        <div className="col gap12 builder-right">
          <div className="hall-filters" role="tablist" aria-label="Step">
            <StepTab on={step === "look"} onClick={() => setStep("look")}>
              1 Look
            </StepTab>
            <StepTab on={step === "personality"} onClick={() => setStep("personality")}>
              2 Personality
            </StepTab>
          </div>
          {step === "look" ? <LookStep look={bot.look} onLook={look} /> : <PersonalityStep bot={bot} onChange={setBot} />}
          <div className="builder-foot">
            <button type="button" className="link" onClick={onCancel}>
              Cancel
            </button>
            <span className="grow" />
            {!ready && <span className="tiny dim2">Name your bot to save it</span>}
            {step === "look" ? (
              <button type="button" className="btn-cream" onClick={() => setStep("personality")}>
                Next: personality
              </button>
            ) : (
              <button type="button" className="btn-cream" disabled={!ready} onClick={() => ready && onSave(ready)}>
                {isNew ? "Hire into the hall" : "Save"}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function Preview({ bot, raging, onRaging, onShuffle }: { bot: Bot; raging: boolean; onRaging: (raging: boolean) => void; onShuffle: () => void }) {
  return (
    <div className="col gap10 builder-left">
      <div className="builder-art">
        <span className="bot-tag" style={{ color: TAG_COLOR[bot.tag] }}>
          {bot.tag}
        </span>
        <BotPortrait look={bot.look} raging={raging} size={300} />
      </div>
      <div className="row gap6">
        <div className="seg grow" role="radiogroup" aria-label="Mood">
          <MoodButton on={!raging} onClick={() => onRaging(false)}>
            Calm
          </MoodButton>
          <MoodButton on={raging} onClick={() => onRaging(true)}>
            Raging
          </MoodButton>
        </div>
        <button type="button" className="btn-line" onClick={onShuffle}>
          Shuffle
        </button>
      </div>
      <span className="disp it bot-name">{bot.name.trim() || "Unnamed bot"}</span>
      <span className="small dim">{bot.line.trim() || "Give them a one-line personality."}</span>
    </div>
  );
}

type Toggle = { on: boolean; onClick: () => void; children: ReactNode };

function MoodButton({ on, onClick, children }: Toggle) {
  return (
    <button type="button" role="radio" aria-checked={on} className={on ? "on" : ""} onClick={onClick}>
      {children}
    </button>
  );
}

function StepTab({ on, onClick, children }: Toggle) {
  return (
    <button type="button" role="tab" aria-selected={on} className={on ? "on" : ""} onClick={onClick}>
      {children}
    </button>
  );
}

function Chip({ on, onClick, children }: Toggle) {
  return (
    <button type="button" className={on ? "on" : ""} aria-pressed={on} onClick={onClick}>
      {children}
    </button>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="col gap6">
      <span className="tiny strong dim">{label}</span>
      {children}
    </label>
  );
}

function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="col gap6">
      <span className="tiny strong dim">{label}</span>
      {children}
    </div>
  );
}

function LookStep({ look, onLook }: { look: BotLook; onLook: (patch: Partial<BotLook>) => void }) {
  return (
    <div className="col gap12">
      {PARTS.map((part) => (
        <Group key={part.key} label={part.label}>
          <div className="chips">
            {part.options.map((o) => (
              <Chip key={o} on={look[part.key] === o} onClick={() => onLook({ [part.key]: o })}>
                {o}
              </Chip>
            ))}
          </div>
        </Group>
      ))}
      <Group label="Paint">
        <div className="row gap6">
          {PAINTS.map((c) => (
            <button key={c} type="button" className={`paint-dot${look.paint === c ? " on" : ""}`} style={{ background: c }} aria-label={`Paint ${c}`} aria-pressed={look.paint === c} onClick={() => onLook({ paint: c })} />
          ))}
        </div>
      </Group>
    </div>
  );
}

function PersonalityStep({ bot, onChange }: { bot: Bot; onChange: (bot: Bot) => void }) {
  return (
    <div className="col gap12">
      <Field label="Name">
        <input className="field" value={bot.name} maxLength={NAME_MAX} placeholder="Gary from Accounts" onChange={(e) => onChange({ ...bot, name: e.target.value })} />
      </Field>
      <Field label="One line about them">
        <input className="field" value={bot.line} maxLength={LINE_MAX} placeholder="Says 'per my last email' a lot." onChange={(e) => onChange({ ...bot, line: e.target.value })} />
      </Field>
      <Field label="Personality (what the agent is told; it changes how they talk, not how well they work)">
        <textarea
          className="field"
          rows={5}
          maxLength={PERSONALITY_MAX}
          value={bot.personality}
          placeholder="You're Gary. Passive-aggressive, extremely organised, ends every reply with a summary nobody asked for."
          onChange={(e) => onChange({ ...bot, personality: e.target.value })}
        />
      </Field>
      <Group label="Strength">
        <div className="chips">
          {TAGS.map((t) => (
            <Chip key={t} on={bot.tag === t} onClick={() => onChange({ ...bot, tag: t })}>
              {t}
            </Chip>
          ))}
        </div>
      </Group>
      <Group label="Runs on">
        <div className="chips">
          {AGENTS.map((p) => (
            <Chip key={p} on={bot.provider === p} onClick={() => onChange({ ...bot, provider: p, model: "" })}>
              <AgentLogo provider={p} size={12} /> {PROVIDERS[p].label}
            </Chip>
          ))}
        </div>
        {bot.provider === "claude" && (
          <div className="chips">
            {CLAUDE_MODELS.map((m) => (
              <Chip key={m.id} on={bot.model === m.id} onClick={() => onChange({ ...bot, model: m.id })}>
                {m.name}
              </Chip>
            ))}
          </div>
        )}
        {bot.provider === "codex" && <span className="tiny dim2">Codex's default model. Change it in the chat's model menu.</span>}
      </Group>
    </div>
  );
}

/** Ready-made characters to start from; everything stays editable. */
function Templates({ picked, onPick }: { picked?: string; onPick: (template: Bot) => void }) {
  return (
    <div className="builder-templates" role="group" aria-label="Start from a template">
      <span className="tiny dim2">Start from</span>
      {BOT_TEMPLATES.map((t) => (
        <button key={t.id} type="button" className={`builder-template${picked === t.id ? " on" : ""}`} title={t.line} aria-pressed={picked === t.id} onClick={() => onPick(t)}>
          <BotPortrait look={t.look} size={34} />
          <span>{t.name}</span>
        </button>
      ))}
    </div>
  );
}
