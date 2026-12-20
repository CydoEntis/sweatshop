import { useState } from "react";
import { blankBot, EYES, finishBot, HEADS, HOLDING, MOUTHS, PAINTS, RATING_NAMES, shuffleLook, skillsOf, TAG_COLOR, TAGS, TOPS, WEAR, type Bot, type BotLook, type BotStatus } from "./bots";
import type { Project } from "../../shared/types";
import { MARK } from "../../shared/ui/Brand";
import { newId } from "../projects/floor";
import { compactNumber } from "../../shared/format";
import { CLAUDE_MODELS } from "../models/models";
import { BotPortrait } from "./BotPortrait";
import { Modal } from "../../shared/ui/Dialogs";
import { AgentLogo, PROVIDERS } from "../../shared/ui/Icons";

/** Where a bot is: running or on a team (on the clock), on the bench, idle, or fired. */
export type Group = "clock" | "bench" | "idle" | "fired";
const GROUPS: { id: Group; label: string; dot: string; empty: string }[] = [
  { id: "clock", label: "On the clock", dot: "#F5C542", empty: "" },
  { id: "bench", label: "On the bench", dot: "#6FD6A8", empty: "" },
  { id: "idle", label: "Idle", dot: "#857B6F", empty: "" },
  { id: "fired", label: "Fired", dot: "#FF1F3D", empty: "Nobody fired yet. Give it time." },
];

/** The projects a bot works on: as a team's PM, or on its team. */
function jobsOf(bot: Bot, projects: Project[]): { project: Project; pm: boolean }[] {
  return projects.filter((p) => p.team && (p.team.pm === bot.id || p.team.bots.includes(bot.id))).map((p) => ({ project: p, pm: p.team?.pm === bot.id }));
}

export function groupOf(bot: Bot, projects: Project[]): Group {
  if (bot.status === "fired") return "fired";
  if (jobsOf(bot, projects).length) return "clock";
  return bot.status === "bench" ? "bench" : "idle";
}

const ago = (at: number, now: number) => {
  const m = Math.round((now - at) / 60_000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.round(h / 24);
  return d < 7 ? `${d}d ago` : `${Math.round(d / 7)}w ago`;
};

/** One line on what a bot is doing, for the roster and the Right now card. */
function doing(bot: Bot, projects: Project[], now: number, bots: Bot[]): { head: string; sub: string; project?: Project } {
  const jobs = jobsOf(bot, projects);
  const last = bot.record.recent?.[0];
  if (bot.status === "fired") return { head: `Fired ${bot.record.fired}×`, sub: last ? `Last job: “${last.title}”${last.where ? ` on ${last.where}` : ""}.` : "Never did a job." };
  const job = jobs[0];
  if (job) {
    const pm = bots.find((b) => b.id === job.project.team?.pm);
    return { head: job.pm ? `PM · ${job.project.name}` : `Helping ${pm?.name ?? "the PM"} · ${job.project.name}`, sub: jobs.length > 1 ? `And ${jobs.length - 1} more project${jobs.length > 2 ? "s" : ""}.` : "Working when an order comes in.", project: job.project };
  }
  if (bot.status === "bench") return { head: "On the bench", sub: "Ready for a Bot team project." };
  return last ? { head: `Idle ${ago(last.at, now).replace(" ago", "")}`, sub: `Last job: “${last.title}”${last.where ? ` on ${last.where}` : ""}.` } : { head: "Idle", sub: "New hire, no jobs yet." };
}

/** Every bot by where it is, and the one you pick: what it's doing, what it's good at, its record. */
export function BreakRoom({
  bots,
  projects,
  onSave,
  onChat,
  onStatus,
  onForget,
  onOpenProject,
  onClose,
  editing: openOn,
}: {
  bots: Bot[];
  projects: Project[];
  /** Opens straight in the builder on this bot (a new one, or one to edit). */
  editing?: Bot;
  onSave: (bot: Bot) => void;
  onChat: (botId: string) => void;
  onStatus: (botId: string, status: BotStatus) => void;
  onForget: (botId: string) => void;
  onOpenProject: (projectId: string) => void;
  onClose: () => void;
}) {
  const [editing, setEditing] = useState<Bot | undefined>(openOn);
  const [picked, setPicked] = useState<string | undefined>(bots.find((b) => b.status !== "fired")?.id);
  const now = Date.now();
  if (editing)
    return (
      <Modal label="Build a bot" width={980} onClose={onClose}>
        <Builder
          initial={editing}
          isNew={!bots.some((b) => b.id === editing.id)}
          onCancel={() => setEditing(undefined)}
          onSave={(bot) => {
            onSave(bot);
            setPicked(bot.id);
            setEditing(undefined);
          }}
        />
      </Modal>
    );
  const bot = bots.find((b) => b.id === picked) ?? bots[0];
  const staff = bots.filter((b) => b.status !== "fired").length;
  return (
    <Modal label="Break Room" width={1080} onClose={onClose}>
      <div className="room">
        <div className="room-head">
          <BrandFace />
          <span className="col gap2 grow">
            <span className="disp it hall-title">Break Room</span>
            <span className="small dim">
              {staff} on staff · click anyone to see what they're up to
            </span>
          </span>
          <button type="button" className="btn-hot" onClick={() => setEditing(blankBot(newId("bot")))}>
            + Build a bot
          </button>
          <button type="button" className="close" aria-label="Close" onClick={onClose}>
            ×
          </button>
        </div>
        <div className="room-cols">
          <nav className="room-roster scrolly" aria-label="Your bots">
            {GROUPS.map((g) => {
              const list = bots.filter((b) => groupOf(b, projects) === g.id);
              if (!list.length && !g.empty) return null;
              return (
                <section key={g.id} className="col gap2">
                  <h3 className="room-group">
                    <span className="dot" style={{ background: g.dot }} />
                    {g.label} <span className="dim2">{list.length}</span>
                  </h3>
                  {list.length === 0 && <p className="small dim2 it room-empty">{g.empty}</p>}
                  {list.map((b) => (
                    <button key={b.id} type="button" className={`room-row${b.id === bot?.id ? " on" : ""}${b.status === "fired" ? " fired" : ""}`} onClick={() => setPicked(b.id)}>
                      <BotPortrait look={b.look} size={38} />
                      <span className="col gap2 grow">
                        <span className="row gap6">
                          <span className="strong ellipsis">{b.name}</span>
                          <span className="tiny strong" style={{ color: TAG_COLOR[b.tag] }}>
                            {b.tag}
                          </span>
                        </span>
                        <span className="small dim ellipsis">{doing(b, projects, now, bots).head}</span>
                      </span>
                    </button>
                  ))}
                </section>
              );
            })}
          </nav>
          {bot ? (
            <Detail
              key={bot.id}
              bot={bot}
              bots={bots}
              projects={projects}
              now={now}
              onEdit={() => setEditing(bot)}
              onChat={() => onChat(bot.id)}
              onStatus={(s) => onStatus(bot.id, s)}
              onForget={() => {
                onForget(bot.id);
                setPicked(undefined);
              }}
              onOpenProject={onOpenProject}
            />
          ) : (
            <div className="room-detail centre dim">Nobody here. Build a bot.</div>
          )}
        </div>
      </div>
    </Modal>
  );
}

/** The app's angry factory, beside the Break Room's title. */
function BrandFace() {
  return <img className="room-face" src={MARK} alt="" width={44} height={44} />;
}

function Detail({
  bot,
  bots,
  projects,
  now,
  onEdit,
  onChat,
  onStatus,
  onForget,
  onOpenProject,
}: {
  bot: Bot;
  bots: Bot[];
  projects: Project[];
  now: number;
  onEdit: () => void;
  onChat: () => void;
  onStatus: (s: BotStatus) => void;
  onForget: () => void;
  onOpenProject: (projectId: string) => void;
}) {
  const [armed, setArmed] = useState(false);
  const fired = bot.status === "fired";
  const group = groupOf(bot, projects);
  const now0 = doing(bot, projects, now, bots);
  const skills = skillsOf(bot);
  const recent = bot.record.recent ?? [];
  const okShare = recent.length ? recent.filter((j) => j.ok).length / recent.length : undefined;
  return (
    <div className={`room-detail scrolly${fired ? " fired" : ""}`}>
      <div className="room-hero">
        <button type="button" className="room-art" onClick={onEdit} title="Change their look or personality">
          <BotPortrait look={bot.look} raging={fired} size={132} />
          {fired && <span className="fired-stamp">FIRED</span>}
        </button>
        <span className="col gap6">
          <span className="row gap6">
            <span className="chip-soft">
              <span className="dot" style={{ background: GROUPS.find((g) => g.id === group)?.dot }} /> {GROUPS.find((g) => g.id === group)?.label}
            </span>
            <span className="chip-soft strong" style={{ color: TAG_COLOR[bot.tag] }}>
              {bot.tag}
            </span>
            <span className="chip-soft">
              <AgentLogo provider={bot.provider} size={11} /> {PROVIDERS[bot.provider].label}
            </span>
          </span>
          <span className="disp it room-name">{bot.name}</span>
          <span className="dim">{bot.line}</span>
        </span>
      </div>

      <div className="room-card">
        <span className="room-label">Right now</span>
        <span className="row gap8">
          <span className="col gap2 grow">
            <span className="strong">{now0.head}</span>
            <span className="small dim">{now0.sub}</span>
          </span>
          {now0.project && (
            <button type="button" className="btn-quiet small-btn" onClick={() => onOpenProject(now0.project!.id)}>
              Go to {now0.project.name}
            </button>
          )}
        </span>
      </div>

      <div className="room-two">
        <div className="room-card">
          <span className="room-label">Good at</span>
          <span className="room-chips">
            {skills.good.map((g) => (
              <span key={g} className="chip-good">
                {g}
              </span>
            ))}
          </span>
          <span className="room-label">Keep away from</span>
          <span className="room-chips">
            {skills.bad.map((g) => (
              <span key={g} className="chip-bad">
                {g}
              </span>
            ))}
          </span>
        </div>
        <div className="room-card">
          <span className="room-label">Ratings</span>
          {RATING_NAMES.map((name, i) => (
            <span key={name} className="room-rating" aria-label={`${name} ${skills.ratings[i]} of 5`}>
              <span className="small">{name}</span>
              <span className="pips">
                {[1, 2, 3, 4, 5].map((n) => (
                  <span key={n} className={n <= skills.ratings[i]! ? (name === "Chaos" ? "on bad" : "on") : ""} />
                ))}
              </span>
            </span>
          ))}
        </div>
      </div>

      <div className="room-card room-stats">
        <span className="col">
          <b className="mono">{bot.record.orders}</b>
          <span className="tiny dim2">orders done</span>
        </span>
        <span className="col">
          <b className="mono">{compactNumber(bot.record.tokens)}</b>
          <span className="tiny dim2">tokens burned</span>
        </span>
        <span className="col">
          <b className="mono" style={{ color: okShare == null ? undefined : okShare >= 0.75 ? "#6FD6A8" : okShare >= 0.5 ? "#F5C542" : "#FF9F1C" }}>
            {okShare == null ? "–" : `${Math.round(okShare * 100)}%`}
          </b>
          <span className="tiny dim2">jobs done right</span>
        </span>
        <span className="col">
          <b className={`mono${bot.record.fired ? " bad" : ""}`}>{bot.record.fired}</b>
          <span className="tiny dim2">times fired</span>
        </span>
        <span className="grow" />
        <span className="room-bars" aria-label="Last jobs">
          {recent
            .slice(0, 8)
            .reverse()
            .map((j, i) => (
              <span key={i} className={j.ok ? "ok" : "bad"} title={`${j.title}${j.ok ? "" : " (failed)"}`} />
            ))}
        </span>
      </div>

      <span className="room-label">Recent work</span>
      {recent.length === 0 ? (
        <p className="small dim2">Nothing yet. Chat with them or put them on a Bot team.</p>
      ) : (
        <ul className="room-work">
          {recent.map((j, i) => (
            <li key={i}>
              <span className={`room-mark ${j.ok ? "ok" : "bad"}`}>{j.ok ? "✓" : "✗"}</span>
              <span className="grow ellipsis">{j.title}</span>
              <span className="mono small dim2">{j.where}</span>
              <span className="small dim2">{ago(j.at, now)}</span>
            </li>
          ))}
        </ul>
      )}

      <div className="room-actions">
        {fired ? (
          <>
            <button type="button" className="btn-cream" onClick={() => onStatus("hire")}>
              Rehire
            </button>
            <span className="grow" />
            <button type="button" className="btn-danger-soft" onClick={() => (armed ? onForget() : setArmed(true))} onBlur={() => setArmed(false)}>
              {armed ? "Sure? Gone forever" : "Fire for good"}
            </button>
          </>
        ) : (
          <>
            <button type="button" className="btn-cream" onClick={onChat}>
              Chat
            </button>
            <button type="button" className="btn-quiet" onClick={() => onStatus(bot.status === "bench" ? "hire" : "bench")}>
              {bot.status === "bench" ? "Take off the bench" : "Put on the bench"}
            </button>
            <button type="button" className="btn-quiet" onClick={onEdit}>
              Edit
            </button>
            <span className="grow" />
            <button type="button" className="btn-danger-soft" onClick={() => onStatus("fired")}>
              Fire
            </button>
          </>
        )}
      </div>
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
