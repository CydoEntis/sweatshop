import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { claudeModels, codexModels, errorText, type ClaudeModel, type CodexModel } from "../../shared/api";
import { isMac } from "../../shared/keys";
import { agentEfforts, CLAUDE_MODELS, claudeChoices, EFFORTS, modelKey, type ModelChoice } from "./models";
import { bossName } from "../projects/floor";
import { loadFavModels, saveFavModels } from "../../shared/storage";
import type { Effort, Project, Provider } from "../../shared/types";
import { AgentLogo, ICON, PROVIDERS, Stroke } from "../../shared/ui/Icons";
import { Skeleton } from "../../shared/ui/Skeleton";

type Tab = "fav" | Provider;
const TABS: Tab[] = ["fav", "claude", "codex"];
const AGENTS: Provider[] = ["claude", "codex"];
const SHORT: Record<Provider, string> = { claude: "Claude", codex: "Codex" };
/** Past this many models a tab shows the first few and a "Show more". */
const COLLAPSE_OVER = 5;
const SHOWN_COLLAPSED = 4;
const SHORTCUTS = 9;
const MOD = isMac ? "⌘" : "Ctrl+";
const STAR = "M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z";

/**
 * Each agent is asked for its models once per run of the app: asking starts the agent's program,
 * and the list only changes when the agent is updated. A failed ask is tried again next time.
 */
const asked: { codex?: Promise<CodexModel[]>; claude?: Promise<ClaudeModel[]> } = {};
const ASK = { codex: codexModels, claude: claudeModels };

function useAgentModels<P extends Provider>(provider: P) {
  type List = Awaited<ReturnType<(typeof ASK)[P]>>;
  const [models, setModels] = useState<List>();
  const [problem, setProblem] = useState<string>();
  useEffect(() => {
    const ask = (asked[provider] ??= ASK[provider]() as never) as Promise<List>;
    let live = true;
    ask.then(
      (m) => live && setModels(m),
      (e: unknown) => {
        asked[provider] = undefined;
        if (live) setProblem(errorText(e));
      },
    );
    return () => {
      live = false;
    };
  }, [provider]);
  return { models, problem };
}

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
  project: Project;
  /** The foreman is mid-order, so the agent can't change until it's done. */
  busy: boolean;
  onPick: (provider: Provider, model: string) => void;
  onEffort: (effort: Effort | undefined) => void;
  onClose: () => void;
}) {
  const codex = useAgentModels("codex");
  const claude = useAgentModels("claude");
  const [tab, setTab] = useState<Tab>(project.provider);
  const [query, setQuery] = useState("");
  const [hi, setHi] = useState<string>();
  const [more, setMore] = useState(false);
  const [favs, setFavs] = useState(loadFavModels);
  const search = useRef<HTMLInputElement>(null);
  useEffect(() => search.current?.focus(), []);

  const all = useMemo<ModelChoice[]>(() => {
    const fallback = codex.models?.find((m) => m.isDefault);
    const codexList: ModelChoice[] = [
      { provider: "codex", id: "", name: "Default", desc: "Let Codex pick", tag: "Recommended", efforts: fallback && agentEfforts(fallback.efforts) },
      ...(codex.models ?? []).map((m) => ({ provider: "codex" as const, id: m.id, name: m.name, desc: m.isDefault ? "Codex's default" : "", efforts: agentEfforts(m.efforts) })),
    ];
    // Until Claude Code answers (or if it can't), its aliases stand in: they always work.
    const claudeList = claude.models?.length ? claudeChoices(claude.models) : CLAUDE_MODELS;
    return [...claudeList, ...codexList];
  }, [codex.models, claude.models]);

  const q = query.trim().toLowerCase();
  const list = q
    ? all.filter((m) => `${m.name} ${m.desc} ${PROVIDERS[m.provider].label}`.toLowerCase().includes(q))
    : tab === "fav"
      ? all.filter((m) => favs.includes(modelKey(m.provider, m.id)))
      : all.filter((m) => m.provider === tab);
  const collapsed = !more && !q && list.length > COLLAPSE_OVER;
  const shown = collapsed ? list.slice(0, SHOWN_COLLAPSED) : list;
  const current = modelKey(project.provider, project.model);
  const hiKey = shown.some((m) => modelKey(m.provider, m.id) === hi) ? hi : shown.some((m) => modelKey(m.provider, m.id) === current) ? current : shown[0] && modelKey(shown[0].provider, shown[0].id);
  const hiModel = all.find((m) => modelKey(m.provider, m.id) === hiKey);
  const switching = hiModel !== undefined && hiModel.provider !== project.provider;
  const efforts = (hiModel ?? all.find((m) => modelKey(m.provider, m.id) === current))?.efforts;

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
  const stepEffort = (step: number) => {
    const ids = EFFORTS.map((e) => e.id).filter((id) => !efforts || efforts.includes(id));
    const at = project.effort ? ids.indexOf(project.effort) : ids.indexOf("medium") - (step > 0 ? 1 : -1);
    const next = ids[Math.max(0, Math.min(ids.length - 1, at + step))];
    if (next) onEffort(next);
  };

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    const keys = shown.map((m) => modelKey(m.provider, m.id));
    const at = hiKey ? keys.indexOf(hiKey) : -1;
    if ((isMac ? e.metaKey : e.ctrlKey) && /^[1-9]$/.test(e.key)) {
      const m = shown[Number(e.key) - 1];
      if (m) {
        e.preventDefault();
        choose(m);
      }
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (keys.length) setHi(keys[(at + (e.key === "ArrowDown" ? 1 : keys.length - 1)) % keys.length]);
    } else if (e.key === "Tab") {
      e.preventDefault();
      const i = TABS.indexOf(q ? project.provider : tab);
      openTab(TABS[(i + (e.shiftKey ? TABS.length - 1 : 1)) % TABS.length] ?? "claude");
    } else if ((e.key === "ArrowRight" || e.key === "ArrowLeft") && !query) {
      e.preventDefault();
      stepEffort(e.key === "ArrowRight" ? 1 : -1);
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (hiModel) choose(hiModel);
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      onClose();
    }
  };

  // Said only when picking would do more than change the model.
  const warning = !switching || project.fresh || !project.foreman
    ? undefined
    : busy
      ? `Mid-order. Switch to ${PROVIDERS[hiModel.provider].label} once the foreman's done.`
      : `Switches ${bossName(project)} to ${PROVIDERS[hiModel.provider].label}, with a recap of this chat.`;

  return (
    <div className="pop-menu model-picker pi" role="dialog" aria-label="Agent, model and reasoning" data-menu>
      <div className="mp-cols">
        <div className="mp-rail" role="tablist" aria-orientation="vertical" aria-label="Agents">
          <RailTab on={!q && tab === "fav"} label="Favourites" onClick={() => openTab("fav")}>
            <svg width="17" height="17" viewBox="0 0 24 24" aria-hidden>
              <path d={STAR} fill={!q && tab === "fav" ? "#F5C542" : "none"} stroke={!q && tab === "fav" ? "#F5C542" : "#857B6F"} strokeWidth="1.7" strokeLinejoin="round" />
            </svg>
          </RailTab>
          <span className="mp-rail-rule" aria-hidden />
          {AGENTS.map((a) => (
            <RailTab key={a} on={!q && tab === a} label={`${PROVIDERS[a].label}${a === project.provider ? " · the foreman now" : ""}`} onClick={() => openTab(a)}>
              <span className="mp-agent">
                <AgentLogo provider={a} size={17} />
                {a === project.provider && <span className="mp-cur" style={{ background: PROVIDERS[a].color }} aria-hidden />}
              </span>
            </RailTab>
          ))}
        </div>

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
              const key = modelKey(m.provider, m.id);
              const fav = favs.includes(key);
              const blocked = busy && m.provider !== project.provider;
              return (
                <div
                  key={key}
                  role="option"
                  aria-selected={key === current}
                  aria-disabled={blocked}
                  className={`mp-row${key === hiKey ? " hi" : ""}${key === current ? " cur" : ""}${blocked ? " blocked" : ""}`}
                  onMouseEnter={() => setHi(key)}
                  onClick={() => choose(m)}
                >
                  <span className="mp-name">{m.name}</span>
                  {(q || tab === "fav") && <span className="mp-sub">{SHORT[m.provider]}</span>}
                  {key === current && <Stroke d="M5 12.5l4.5 4.5L19 7" size={12} width={2.8} />}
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
                      toggleFav(key);
                    }}
                  >
                    <svg width="13" height="13" viewBox="0 0 24 24" aria-hidden>
                      <path d={STAR} fill={fav ? "#F5C542" : "none"} stroke={fav ? "#F5C542" : "#5A4F43"} strokeWidth="1.7" strokeLinejoin="round" />
                    </svg>
                  </button>
                  {i < SHORTCUTS && <span className="mp-key mono">{`${MOD}${i + 1}`}</span>}
                </div>
              );
            })}
            {collapsed && (
              <button type="button" className="mp-more" onClick={() => setMore(true)}>
                Show {list.length - SHOWN_COLLAPSED} more
              </button>
            )}
            {!shown.length && <p className="mp-empty">{tab === "fav" && !q ? "No favourites yet. Star a model to pin it here." : "No models match."}</p>}
            {!q && tab === "codex" && !codex.models && !codex.problem && <Skeleton rows={4} icon label="Asking Codex for its models" />}
            {codex.problem && (q || tab === "codex") && <p className="mp-empty err">{codex.problem}</p>}
          </div>
        </div>

        <div className="mp-effort" role="radiogroup" aria-label="Reasoning">
          <div className="mp-effort-head">Reasoning</div>
          {EFFORTS.map((e) => {
            const on = project.effort === e.id;
            const takes = !efforts || efforts.includes(e.id);
            return (
              <button
                key={e.id}
                type="button"
                role="radio"
                aria-checked={on}
                disabled={!takes}
                className={`mp-eff${on ? " on" : ""}`}
                title={takes ? e.desc : `${hiModel?.name ?? "This model"} doesn't take this level`}
                onClick={() => onEffort(on ? undefined : e.id)}
              >
                <span className="grow">{e.name}</span>
                {on && <Stroke d="M5 12.5l4.5 4.5L19 7" size={12} width={2.8} />}
              </button>
            );
          })}
        </div>
      </div>
      {warning && <div className="mp-foot">{warning}</div>}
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
