import { useState } from "react";
import { blankBot, EYES, finishBot, HEADS, HOLDING, MOUTHS, PAINTS, shuffleLook, STATUS_WORD, TAG_COLOR, TAGS, TOPS, WEAR, type Bot, type BotLook, type BotStatus } from "../lib/bots";
import { newId } from "../lib/floor";
import { compactNumber } from "../lib/format";
import { CLAUDE_MODELS } from "../lib/models";
import { BotPortrait } from "./BotPortrait";
import { Modal } from "./Dialogs";
import { AgentLogo, PROVIDERS } from "./Icons";

type Filter = "all" | "bench" | "fired";
const FILTERS: { id: Filter; label: string; of: (b: Bot) => boolean }[] = [
  { id: "all", label: "All", of: (b) => b.status !== "fired" },
  { id: "bench", label: "Bench", of: (b) => b.status === "bench" },
  { id: "fired", label: "Fired", of: (b) => b.status === "fired" },
];

/** Every bot, what they've done, and where to chat with, bench, fire or build one. */
export function HiringHall({
  bots,
  onSave,
  onChat,
  onStatus,
  onForget,
  onClose,
  editing: openOn,
}: {
  bots: Bot[];
  /** Opens straight in the builder on this bot (a new one, or one to edit). */
  editing?: Bot;
  onSave: (bot: Bot) => void;
  onChat: (botId: string) => void;
  onStatus: (botId: string, status: BotStatus) => void;
  onForget: (botId: string) => void;
  onClose: () => void;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const [editing, setEditing] = useState<Bot | undefined>(openOn);
  if (editing)
    return (
      <Modal label="Build a bot" width={980} onClose={onClose}>
        <Builder
          initial={editing}
          isNew={!bots.some((b) => b.id === editing.id)}
          onCancel={() => setEditing(undefined)}
          onSave={(bot) => {
            onSave(bot);
            setEditing(undefined);
          }}
        />
      </Modal>
    );
  const shown = bots.filter(FILTERS.find((f) => f.id === filter)?.of ?? (() => true));
  return (
    <Modal label="Hiring Hall" width={1040} onClose={onClose}>
      <div className="hall-head">
        <div className="col gap2">
          <span className="disp it hall-title">Hiring Hall</span>
          <span className="small dim">Bots keep their personality, their notes and their record between chats.</span>
        </div>
        <span className="grow" />
        <button type="button" className="btn-hot" onClick={() => setEditing(blankBot(newId("bot")))}>
          + Build a bot
        </button>
        <button type="button" className="close" aria-label="Close" onClick={onClose}>
          ×
        </button>
      </div>
      <div className="hall-filters" role="tablist" aria-label="Show">
        {FILTERS.map((f) => (
          <button key={f.id} type="button" role="tab" aria-selected={filter === f.id} className={filter === f.id ? "on" : ""} onClick={() => setFilter(f.id)}>
            {f.label} <span className="dim2">{bots.filter(f.of).length}</span>
          </button>
        ))}
      </div>
      {shown.length === 0 ? (
        <div className="dim centre hall-empty">{filter === "fired" ? "Nobody's been fired. Yet." : "Nobody here. Build a bot."}</div>
      ) : (
        <div className="hall-grid">
          {shown.map((b) => (
            <BotCard key={b.id} bot={b} onChat={() => onChat(b.id)} onEdit={() => setEditing(b)} onStatus={(s) => onStatus(b.id, s)} onForget={() => onForget(b.id)} />
          ))}
        </div>
      )}
    </Modal>
  );
}

function BotCard({ bot, onChat, onEdit, onStatus, onForget }: { bot: Bot; onChat: () => void; onEdit: () => void; onStatus: (s: BotStatus) => void; onForget: () => void }) {
  const [armed, setArmed] = useState(false);
  const fired = bot.status === "fired";
  return (
    <div className={`bot-card${fired ? " fired" : ""}`}>
      <span className="bot-tag" style={{ color: TAG_COLOR[bot.tag] }}>
        {bot.tag}
      </span>
      <button type="button" className="bot-art" onClick={onEdit} title="Change their look or personality">
        <BotPortrait look={bot.look} size={150} />
        {fired && <span className="fired-stamp">FIRED</span>}
      </button>
      <div className="col gap2 bot-words">
        <span className="disp it bot-name">{bot.name}</span>
        <span className="small dim bot-line">{bot.line}</span>
        <span className={`tiny strong bot-status st-${bot.status}`}>
          <span className="dot" /> {STATUS_WORD[bot.status]} · <AgentLogo provider={bot.provider} size={11} /> {PROVIDERS[bot.provider].label}
        </span>
      </div>
      <div className="bot-stats">
        <span>
          <b className="mono">{bot.record.orders}</b> orders
        </span>
        <span>
          <b className="mono">{compactNumber(bot.record.tokens)}</b> burned
        </span>
        <span className={bot.record.fired ? "bad" : ""}>
          <b className="mono">{bot.record.fired}×</b> fired
        </span>
      </div>
      {fired ? (
        <div className="col gap6">
          <button type="button" className="btn-cream" onClick={() => onStatus("hire")}>
            Rehire
          </button>
          <button type="button" className="btn-line danger" onClick={() => (armed ? onForget() : setArmed(true))} onBlur={() => setArmed(false)}>
            {armed ? "Click again: gone for good" : "Fire for good"}
          </button>
        </div>
      ) : (
        <div className="col gap6">
          <button type="button" className="btn-cream" onClick={onChat}>
            Chat
          </button>
          <div className="row gap6">
            <button type="button" className="btn-line grow" onClick={() => onStatus(bot.status === "bench" ? "hire" : "bench")}>
              {bot.status === "bench" ? "Off the bench" : "Add to bench"}
            </button>
            <button type="button" className="btn-line danger" onClick={() => onStatus("fired")}>
              Fire
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

const PARTS: { key: keyof Omit<BotLook, "paint">; label: string; options: readonly string[] }[] = [
  { key: "head", label: "Head", options: HEADS },
  { key: "eyes", label: "Eyes", options: EYES },
  { key: "mouth", label: "Mouth", options: MOUTHS },
  { key: "top", label: "Up top", options: TOPS },
  { key: "holding", label: "Holding", options: HOLDING },
  { key: "wear", label: "Wear and tear", options: WEAR },
];

function Builder({ initial, isNew, onCancel, onSave }: { initial: Bot; isNew: boolean; onCancel: () => void; onSave: (bot: Bot) => void }) {
  const [bot, setBot] = useState(initial);
  const [step, setStep] = useState<"look" | "personality">("look");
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
      <div className="builder-cols">
        <div className="col gap10 builder-left">
          <div className="builder-art">
            <span className="bot-tag" style={{ color: TAG_COLOR[bot.tag] }}>
              {bot.tag}
            </span>
            <BotPortrait look={bot.look} raging={raging} size={300} />
          </div>
          <div className="row gap6">
            <div className="seg grow" role="radiogroup" aria-label="Mood">
              <button type="button" role="radio" aria-checked={!raging} className={!raging ? "on" : ""} onClick={() => setRaging(false)}>
                Calm
              </button>
              <button type="button" role="radio" aria-checked={raging} className={raging ? "on" : ""} onClick={() => setRaging(true)}>
                Raging
              </button>
            </div>
            <button type="button" className="btn-line" onClick={() => look(shuffleLook())}>
              Shuffle
            </button>
          </div>
          <span className="disp it bot-name">{bot.name.trim() || "Unnamed bot"}</span>
          <span className="small dim">{bot.line.trim() || "Give them a one-line personality."}</span>
        </div>
        <div className="col gap12 builder-right">
          <div className="hall-filters" role="tablist" aria-label="Step">
            <button type="button" role="tab" aria-selected={step === "look"} className={step === "look" ? "on" : ""} onClick={() => setStep("look")}>
              1 Look
            </button>
            <button type="button" role="tab" aria-selected={step === "personality"} className={step === "personality" ? "on" : ""} onClick={() => setStep("personality")}>
              2 Personality
            </button>
          </div>
          {step === "look" ? (
            <div className="col gap12">
              {PARTS.map((part) => (
                <div key={part.key} className="col gap6">
                  <span className="tiny strong dim">{part.label}</span>
                  <div className="chips">
                    {part.options.map((o) => (
                      <button key={o} type="button" className={bot.look[part.key] === o ? "on" : ""} aria-pressed={bot.look[part.key] === o} onClick={() => look({ [part.key]: o })}>
                        {o}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
              <div className="col gap6">
                <span className="tiny strong dim">Paint</span>
                <div className="row gap6">
                  {PAINTS.map((c) => (
                    <button key={c} type="button" className={`paint-dot${bot.look.paint === c ? " on" : ""}`} style={{ background: c }} aria-label={`Paint ${c}`} aria-pressed={bot.look.paint === c} onClick={() => look({ paint: c })} />
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="col gap12">
              <label className="col gap6">
                <span className="tiny strong dim">Name</span>
                <input className="field" value={bot.name} maxLength={40} placeholder="Gary from Accounts" onChange={(e) => setBot({ ...bot, name: e.target.value })} />
              </label>
              <label className="col gap6">
                <span className="tiny strong dim">One line about them</span>
                <input className="field" value={bot.line} maxLength={120} placeholder="Says 'per my last email' a lot." onChange={(e) => setBot({ ...bot, line: e.target.value })} />
              </label>
              <label className="col gap6">
                <span className="tiny strong dim">Personality (what the agent is told; it changes how they talk, not how well they work)</span>
                <textarea
                  className="field"
                  rows={5}
                  maxLength={1500}
                  value={bot.personality}
                  placeholder="You're Gary. Passive-aggressive, extremely organised, ends every reply with a summary nobody asked for."
                  onChange={(e) => setBot({ ...bot, personality: e.target.value })}
                />
              </label>
              <div className="col gap6">
                <span className="tiny strong dim">Strength</span>
                <div className="chips">
                  {TAGS.map((t) => (
                    <button key={t} type="button" className={bot.tag === t ? "on" : ""} aria-pressed={bot.tag === t} onClick={() => setBot({ ...bot, tag: t })}>
                      {t}
                    </button>
                  ))}
                </div>
              </div>
              <div className="col gap6">
                <span className="tiny strong dim">Runs on</span>
                <div className="chips">
                  {(["claude", "codex"] as const).map((p) => (
                    <button key={p} type="button" className={bot.provider === p ? "on" : ""} aria-pressed={bot.provider === p} onClick={() => setBot({ ...bot, provider: p, model: "" })}>
                      <AgentLogo provider={p} size={12} /> {PROVIDERS[p].label}
                    </button>
                  ))}
                </div>
                {bot.provider === "claude" && (
                  <div className="chips">
                    {CLAUDE_MODELS.map((m) => (
                      <button key={m.id} type="button" className={bot.model === m.id ? "on" : ""} aria-pressed={bot.model === m.id} onClick={() => setBot({ ...bot, model: m.id })}>
                        {m.name}
                      </button>
                    ))}
                  </div>
                )}
                {bot.provider === "codex" && <span className="tiny dim2">Codex's default model. Change it in the chat's model menu.</span>}
              </div>
            </div>
          )}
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
