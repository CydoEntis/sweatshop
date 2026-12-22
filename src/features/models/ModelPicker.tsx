import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { isMac } from "../../shared/keys";
import { loadFavModels, saveFavModels } from "../../shared/storage";
import type { Effort, Project, Provider } from "../../shared/types";
import { AgentLogo, ICON, PROVIDERS, Stroke } from "../../shared/ui/Icons";
import { Skeleton } from "../../shared/ui/Skeleton";
import { bossName } from "../projects/floor";
import { EFFORTS, modelKey, type ModelChoice } from "./models";
import { allChoices, choiceKey, folds, highlightKey, nextTab, SHOWN_COLLAPSED, stepEffort, tabChoices, type Tab } from "./picker";
import { ASK, useAgentModels } from "./useAgentModels";
import { ErrorNote } from "../../shared/ui/ErrorNote";

const AGENTS: Provider[] = ["claude", "codex"];
const SHORT: Record<Provider, string> = { claude: "Claude", codex: "Codex" };
const SHORTCUTS = 9;
const MOD = isMac ? "⌘" : "Ctrl+";
const STAR = "M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z";
const TICK = "M5 12.5l4.5 4.5L19 7";
const STAR_ON = "#F5C542";

/** What the picker changes: a chat's foreman, or a bot in the builder (which has no foreman yet). */
export type PickerFor = Pick<Project, "provider" | "model" | "effort"> & Partial<Pick<Project, "fresh" | "foreman" | "bot" | "team">>;

/**
 * The agent, model and reasoning picker: agents down the left, their models in the middle, reasoning
 * on the right. Picking another agent's model switches the foreman; the chat stays and the new agent
 * gets a recap of it.
 */
export function ModelPicker({
  project,
  busy,
  onPick,
  onEffort,
  onClose,
}: {
  project: PickerFor;
  /** The foreman is mid-order, so the agent can't change until it's done. */
  busy: boolean;
  onPick: (provider: Provider, model: string) => void;
  onEffort: (effort: Effort | undefined) => void;
  onClose: () => void;
}) {
  const codex = useAgentModels(ASK.codex);
  const claude = useAgentModels(ASK.claude);
  const [tab, setTab] = useState<Tab>(project.provider);
  const [query, setQuery] = useState("");
  const [hi, setHi] = useState<string>();
  const [more, setMore] = useState(false);
  const [favs, setFavs] = useState(loadFavModels);
  const search = useRef<HTMLInputElement>(null);
  useEffect(() => search.current?.focus(), []);

  const all = useMemo(() => allChoices(codex.models, claude.models), [codex.models, claude.models]);
  const q = query.trim().toLowerCase();
  const list = tabChoices(all, q, tab, favs);
  const collapsed = folds(list, more, q);
  const shown = collapsed ? list.slice(0, SHOWN_COLLAPSED) : list;
  const current = modelKey(project.provider, project.model);
  const hiKey = highlightKey(shown, hi, current);
  const hiModel = all.find((m) => choiceKey(m) === hiKey);
  const efforts = (hiModel ?? all.find((m) => choiceKey(m) === current))?.efforts;

  const choose = (m: ModelChoice) => {
    if (m.provider !== project.provider && busy) return;
    onPick(m.provider, m.id);
    onClose();
  };
  const toggleFav = (key: string) => {
    const next = favs.includes(key) ? favs.filter((k) => k !== key) : [...favs, key];
    setFavs(next);
    saveFavModels(next);
  };
  const openTab = (t: Tab) => {
    setTab(t);
    setQuery("");
    setHi(undefined);
    setMore(false);
  };
  const moveHighlight = (down: boolean) => {
    const keys = shown.map(choiceKey);
    const at = hiKey ? keys.indexOf(hiKey) : -1;
    if (keys.length) setHi(keys[(at + (down ? 1 : keys.length - 1)) % keys.length]);
  };

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if ((isMac ? e.metaKey : e.ctrlKey) && /^[1-9]$/.test(e.key)) {
      const m = shown[Number(e.key) - 1];
      if (m) {
        e.preventDefault();
        choose(m);
      }
      return;
    }
    const act = KEYS[e.key];
    if (!act || ((e.key === "ArrowRight" || e.key === "ArrowLeft") && query)) return;
    e.preventDefault();
    if (act === "down" || act === "up") moveHighlight(act === "down");
    else if (act === "tab") openTab(nextTab(q ? project.provider : tab, e.shiftKey));
    else if (act === "more" || act === "less") {
      const next = stepEffort(efforts, project.effort, act === "more" ? 1 : -1);
      if (next) onEffort(next);
    } else if (act === "pick") {
      if (hiModel) choose(hiModel);
    } else {
      e.stopPropagation();
      onClose();
    }
  };

  return (
    <div className="pop-menu model-picker pi" role="dialog" aria-label="Agent, model and reasoning" data-menu>
      <div className="mp-cols">
        <AgentRail provider={project.provider} foreman={Boolean(project.foreman)} tab={q ? undefined : tab} onTab={openTab} />
        <div className="mp-models">
          <label className="mp-search">
            <Stroke d={ICON.search} size={13} width={2.2} />
            <input
              ref={search}
              aria-label="Search models"
              placeholder="Search models…"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setHi(undefined);
              }}
              onKeyDown={onKey}
            />
          </label>
          <div className="mp-list scrolly" role="listbox" aria-label="Models">
            {shown.map((m, i) => {
              const key = choiceKey(m);
              return (
                <ModelRow
                  key={key}
                  model={m}
                  hi={key === hiKey}
                  current={key === current}
                  blocked={busy && m.provider !== project.provider}
                  fav={favs.includes(key)}
                  agentShown={Boolean(q) || tab === "fav"}
                  shortcut={i < SHORTCUTS ? `${MOD}${i + 1}` : undefined}
                  onPoint={() => setHi(key)}
                  onChoose={() => choose(m)}
                  onStar={() => toggleFav(key)}
                />
              );
            })}
            {collapsed && (
              <button type="button" className="mp-more" onClick={() => setMore(true)}>
                Show {list.length - SHOWN_COLLAPSED} more
              </button>
            )}
            {!shown.length && <p className="mp-empty">{tab === "fav" && !q ? "No favourites yet. Star a model to pin it here." : "No models match."}</p>}
            {!q && tab === "codex" && !codex.models && !codex.problem && <Skeleton rows={4} icon label="Asking Codex for its models" />}
            {codex.problem && (q || tab === "codex") && <ErrorNote className="mp-empty" text={codex.problem} />}
          </div>
        </div>
        <EffortColumn effort={project.effort} takes={efforts} modelName={hiModel?.name} onEffort={onEffort} />
      </div>
      <SwitchWarning project={project} busy={busy} to={hiModel?.provider} />
    </div>
  );
}

type KeyAct = "down" | "up" | "tab" | "more" | "less" | "pick" | "close";
const KEYS: Partial<Record<string, KeyAct>> = { ArrowDown: "down", ArrowUp: "up", Tab: "tab", ArrowRight: "more", ArrowLeft: "less", Enter: "pick", Escape: "close" };

/** Said only when picking would do more than change the model. */
function SwitchWarning({ project, busy, to }: { project: PickerFor; busy: boolean; to?: Provider }) {
  if (!to || to === project.provider || project.fresh || !project.foreman) return null;
  const agent = PROVIDERS[to].label;
  return <div className="mp-foot">{busy ? `Mid-order. Switch to ${agent} once the foreman's done.` : `Switches ${bossName(project)} to ${agent}, with a recap of this chat.`}</div>;
}

function StarIcon({ on, size, idle }: { on: boolean; size: number; idle: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      <path d={STAR} fill={on ? STAR_ON : "none"} stroke={on ? STAR_ON : idle} strokeWidth="1.7" strokeLinejoin="round" />
    </svg>
  );
}

/** Favourites, then each agent; `tab` is undefined while a search spans them all. */
function AgentRail({ provider, foreman, tab, onTab }: { provider: Provider; foreman: boolean; tab?: Tab; onTab: (tab: Tab) => void }) {
  return (
    <div className="mp-rail" role="tablist" aria-orientation="vertical" aria-label="Agents">
      <RailTab on={tab === "fav"} label="Favourites" onClick={() => onTab("fav")}>
        <StarIcon on={tab === "fav"} size={17} idle="#857B6F" />
      </RailTab>
      <span className="mp-rail-rule" aria-hidden />
      {AGENTS.map((a) => (
        <RailTab key={a} on={tab === a} label={`${PROVIDERS[a].label}${a === provider ? (foreman ? " · the foreman now" : " · picked") : ""}`} onClick={() => onTab(a)}>
          <span className="mp-agent">
            <AgentLogo provider={a} size={17} />
            {a === provider && <span className="mp-cur" style={{ background: PROVIDERS[a].color }} aria-hidden />}
          </span>
        </RailTab>
      ))}
    </div>
  );
}

function RailTab({ on, label, onClick, children }: { on: boolean; label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" role="tab" aria-selected={on} aria-label={label} title={label} className={`mp-tab${on ? " on" : ""}`} onClick={onClick}>
      {children}
    </button>
  );
}

function ModelRow({
  model: m,
  hi,
  current,
  blocked,
  fav,
  agentShown,
  shortcut,
  onPoint,
  onChoose,
  onStar,
}: {
  model: ModelChoice;
  hi: boolean;
  current: boolean;
  blocked: boolean;
  fav: boolean;
  agentShown: boolean;
  shortcut?: string;
  onPoint: () => void;
  onChoose: () => void;
  onStar: () => void;
}) {
  return (
    <div role="option" aria-selected={current} aria-disabled={blocked} className={`mp-row${hi ? " hi" : ""}${current ? " cur" : ""}${blocked ? " blocked" : ""}`} onMouseEnter={onPoint} onClick={onChoose}>
      <span className="mp-name">{m.name}</span>
      {agentShown && <span className="mp-sub">{SHORT[m.provider]}</span>}
      {current && <Stroke d={TICK} size={12} width={2.8} />}
      <span className="grow" />
      {m.tag && <span className={`mp-tag${m.tag === "Recommended" ? " rec" : ""}`}>{m.tag}</span>}
      <button
        type="button"
        className={`mp-star${fav ? " on" : ""}`}
        aria-label={fav ? `Unstar ${m.name}` : `Star ${m.name}`}
        aria-pressed={fav}
        // The search box keeps the focus, so the picker's keys still work after a star.
        onMouseDown={(e) => e.preventDefault()}
        onClick={(e) => {
          e.stopPropagation();
          onStar();
        }}
      >
        <StarIcon on={fav} size={13} idle="#5A4F43" />
      </button>
      {shortcut && <span className="mp-key mono">{shortcut}</span>}
    </div>
  );
}

/** The reasoning levels; the ones the highlighted model doesn't take are greyed out. */
function EffortColumn({ effort, takes, modelName, onEffort }: { effort?: Effort; takes?: Effort[]; modelName?: string; onEffort: (effort: Effort | undefined) => void }) {
  return (
    <div className="mp-effort" role="radiogroup" aria-label="Reasoning">
      <div className="mp-effort-head">Reasoning</div>
      {EFFORTS.map((e) => {
        const on = effort === e.id;
        const ok = !takes || takes.includes(e.id);
        return (
          <button key={e.id} type="button" role="radio" aria-checked={on} disabled={!ok} className={`mp-eff${on ? " on" : ""}`} title={ok ? e.desc : `${modelName ?? "This model"} doesn't take this level`} onClick={() => onEffort(on ? undefined : e.id)}>
            <span className="grow">{e.name}</span>
            {on && <Stroke d={TICK} size={12} width={2.8} />}
          </button>
        );
      })}
    </div>
  );
}
