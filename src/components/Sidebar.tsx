import { useEffect, useRef, useState, type ReactNode } from "react";
import { errorText, machineCheck } from "../lib/api";
import { currentShift, elapsed, projectTokens, STATUS_COLOR, STATUS_WORD } from "../lib/crew";
import { lastOrder, runningReply, sessionTitle, sideBucket, type SideBucket } from "../lib/floor";
import { GROUP_BYS, machineOf, sideGroups, SORT_BYS, THIS_PC, type SideView } from "../lib/sideView";
import { compactNumber, folderName, homePath, minSec, shortAgo } from "../lib/format";
import { levelForHeat } from "../lib/heat";
import { isMac, matches, showCombo } from "../lib/keys";
import { EFFORTS, modelName } from "../lib/models";
import { helperTag } from "../lib/names";
import { LEVELS } from "../lib/rage";
import type { Helper, Machine, Project, Reply } from "../lib/types";
import type { MenuAt } from "./ContextMenu";
import type { AlertKind } from "../lib/notify";
import { STATUS_WORD as BOT_STATUS, TAG_COLOR, type Bot } from "../lib/bots";
import { BotPortrait } from "./BotPortrait";
import { AngryFlame, Flame, FolderMark, HelperAvatar, ICON, PROVIDERS, StatusIcon, Stroke } from "./Icons";
import { Hint } from "./Hint";
import { Switch } from "./Settings";

const MAX_NAME = 60;
/** A card shows this many helper dots; the words beside them count the rest. */
const DOTS_SHOWN = 5;
/** An opened card lists this many helpers before "+N more". */
const ROWS_SHOWN = 5;
/** The hover card waits this long, and much less when it's already up and the pointer moves to the next card. */
const HOVER_DELAY_MS = 380;
const HOVER_MOVE_MS = 60;
/** The hover card's rough height, so it never runs off the bottom of the window. */
const HOVER_HEIGHT = 340;
/** A machine's online check is reused for this long before the sidebar asks again. */
const CHECK_TTL_MS = 120_000;

const SEARCH_KEY = "Mod+K";
const MONITOR = "M3 4h18v12H3zM8 20h8M12 16v4";
const PLUS = "M12 5v14M5 12h14";
const SLIDERS = "M4 7h10M18 7h2M4 17h4M12 17h8M14 4.5v5M8 14.5v5";
const OS_NAME = isMac ? "macOS" : typeof navigator !== "undefined" && /Win/.test(navigator.platform) ? "Windows" : "Linux";
const ONLINE = "#6FD6A8";

/** Which machines the sidebar shows: all of them, this one, or one machine's id. */
type MachineFilter = string;
type Check = { state: "checking" | "online" | "offline"; detail?: string };
type Access = { name: string; danger: boolean };

const lastReply = (p: Project) => p.messages.findLast((m): m is Reply => m.kind === "reply" && !m.handover);
const liveCrew = (p: Project) => (currentShift(p)?.crew ?? []).filter((h) => h.status !== "slipped");
const crewColor = (h: Helper, rage: string) => (h.status === "working" ? rage : STATUS_COLOR[h.status]);
const crewWord = (h: Helper, now: number) => (h.status === "working" ? elapsed(h, now) : STATUS_WORD[h.status].toLowerCase());

function branchOf(p: Project): string | undefined {
  if (p.noProject || !p.isRepo) return undefined;
  return p.branch.mode === "stay" ? p.currentBranch : p.branch.branch || "new branch";
}
const inWorktree = (p: Project) => p.branch.worktree && p.branch.mode !== "stay" && !p.noProject;
const projectFolder = (p: Project) => (p.bot ? `Chat with ${p.name}` : p.noProject ? "No project" : folderName(p.root) || "No folder yet");

export function Sidebar({
  projects,
  selectedId,
  heats,
  now,
  justIn,
  onSelect,
  onNew,
  newKey,
  onOpenHelper,
  renaming,
  onStartRename,
  onRename,
  onMenu,
  machines,
  access,
  onAddMachine,
  onSettings,
  score,
  sound,
  view,
  onView,
  update,
  bots,
  unread,
}: {
  projects: Project[];
  selectedId?: string;
  heats: Record<string, number>;
  now: number;
  justIn?: string;
  onSelect: (id: string) => void;
  onNew: () => void;
  /** The new-project shortcut, for the button's tooltip. */
  newKey: string;
  onOpenHelper: (projectId: string, helperId: string) => void;
  /** The project whose name is being edited in place. */
  renaming?: string;
  onStartRename: (projectId: string) => void;
  /** Called with "" when the edit is dropped. */
  onRename: (projectId: string, name: string) => void;
  onMenu: (projectId: string, at: MenuAt) => void;
  machines: Machine[];
  /** What the foreman may do without asking (Settings), for the hover card. */
  access: Access;
  onAddMachine: () => void;
  onSettings: () => void;
  /** Your score, rank and achievements, above Settings. */
  score: ReactNode;
  sound: { on: boolean; onToggle: () => void };
  /** How the project list is grouped and sorted. */
  view: SideView;
  onView: (view: SideView) => void;
  /** A newer Sweatshop, waiting to be installed from Settings. */
  update?: { version: string; onOpen: () => void };
  /** Projects and bot chats that finished or need the boss since they last looked. */
  unread: Record<string, AlertKind>;
  /** The Bots tab: the roster, each bot's chat, and the doors to the Break Room. */
  bots: {
    roster: Bot[];
    onChat: (botId: string) => void;
    onHall: () => void;
    onBuild: () => void;
    onMenu: (botId: string, at: MenuAt) => void;
  };
}) {
  const selected = projects.find((p) => p.id === selectedId);
  const [tab, setTab] = useState<"projects" | "bots">(selected?.bot ? "bots" : "projects");
  // Opening a bot's chat from anywhere shows the Bots tab; opening a project shows Projects.
  useEffect(() => {
    if (selected) setTab(selected.bot ? "bots" : "projects");
  }, [selected?.id, selected?.bot]); // the whole project changes on every event; only a new selection should switch tabs
  const [query, setQuery] = useState<string>();
  const [viewing, setViewing] = useState(false);
  const [filter, setFilter] = useState<MachineFilter>("all");
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [allRows, setAllRows] = useState<Record<string, boolean>>({});
  const [hover, setHover] = useState<{ id: string; top: number; left: number }>();
  const hoverTimer = useRef<number>(undefined);
  const searchField = useRef<HTMLInputElement>(null);

  const openSearch = () => {
    setQuery((q) => q ?? "");
    requestAnimationFrame(() => searchField.current?.focus());
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!matches(e, SEARCH_KEY)) return;
      e.preventDefault();
      setQuery((q) => q ?? "");
      requestAnimationFrame(() => searchField.current?.focus());
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => () => window.clearTimeout(hoverTimer.current), []);
  // A filter for a machine that has since been removed would hide everything.
  const shownFilter = filter === "all" || filter === THIS_PC || machines.some((m) => m.id === filter) ? filter : "all";

  const q = query?.trim().toLowerCase() ?? "";
  const work = projects.filter((p) => !p.bot);
  const visible = work.filter((p) => {
    if (shownFilter !== "all" && machineOf(p) !== shownFilter) return false;
    if (!q) return true;
    return [sessionTitle(p), projectFolder(p), branchOf(p) ?? "", p.machine?.name ?? ""].some((text) => text.toLowerCase().includes(q));
  });

  const hoverIn = (id: string, el: HTMLElement) => {
    window.clearTimeout(hoverTimer.current);
    hoverTimer.current = window.setTimeout(
      () => {
        if (!el.isConnected) return;
        const r = el.getBoundingClientRect();
        const side = el.closest(".side")?.getBoundingClientRect();
        setHover({ id, top: Math.max(56, Math.min(r.top - 4, window.innerHeight - HOVER_HEIGHT)), left: (side?.right ?? r.right) + 8 });
      },
      hover ? HOVER_MOVE_MS : HOVER_DELAY_MS,
    );
  };
  const hoverOut = () => {
    window.clearTimeout(hoverTimer.current);
    setHover(undefined);
  };
  const hovered = hover && !renaming && projects.find((p) => p.id === hover.id);

  return (
    <aside className="side" aria-label="Sidebar">
      <div className="side-tabs" role="tablist" aria-label="Sidebar">
        <button type="button" role="tab" aria-selected={tab === "projects"} className={tab === "projects" ? "on" : ""} onClick={() => setTab("projects")}>
          Projects
          {Object.keys(unread).some((id) => projects.find((p) => p.id === id && !p.bot)) && <span className="unread-dot" aria-label="Unread" />}
        </button>
        <button type="button" role="tab" aria-selected={tab === "bots"} className={tab === "bots" ? "on" : ""} onClick={() => setTab("bots")}>
          Bots
          <BusyCount n={busyBots(projects, bots.roster).size} />
          {Object.keys(unread).some((id) => projects.find((p) => p.id === id && p.bot)) && <span className="unread-dot" aria-label="Unread" />}
        </button>
        <Hint id="bots" ready={tab === "bots"} place="below">
          Bots are characters who remember you. Chat with one, put a few on a team, or build your own in the Break Room.
        </Hint>
        <Hint id="menu" ready={tab === "projects" && projects.some((p) => !p.bot && p.messages.some((m) => m.kind === "reply" && m.done))} place="below">
          Right-click a project in this list to rename it, fire its foreman or close it.
        </Hint>
      </div>
      {tab === "bots" ? (
        <BotsTab projects={projects} selectedId={selectedId} {...bots} unread={unread} onHoverOut={hoverOut} />
      ) : (
        <>
      <div className="side-top">
        {query === undefined ? (
          <>
            <button type="button" className="side-new" title={`New project (${showCombo(newKey)})`} onClick={onNew}>
              <Stroke d={PLUS} size={14} width={2.2} />
              New project
            </button>
            <button type="button" className="side-icon" aria-label="Search projects" title={`Search (${showCombo(SEARCH_KEY)})`} onClick={openSearch}>
              <Stroke d={ICON.search} size={14} width={2.2} />
            </button>
            <ViewMenu view={view} open={viewing} onOpen={setViewing} onView={onView} />
          </>
        ) : (
          <div className="side-search">
            <Stroke d={ICON.search} size={13} width={2.2} />
            <input
              ref={searchField}
              aria-label="Search projects"
              placeholder="Search sessions"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onBlur={() => !query && setQuery(undefined)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.stopPropagation();
                  setQuery(undefined);
                }
              }}
            />
            <button type="button" className="side-icon small" aria-label="Close search" onClick={() => setQuery(undefined)}>
              <Stroke d="M6 6l12 12M18 6L6 18" size={11} width={2.4} />
            </button>
          </div>
        )}
      </div>

      <div className="scrolly side-scroll" onScroll={hoverOut}>
        {work.length === 0 && <p className="side-empty">No projects yet.</p>}
        {work.length > 0 && visible.length === 0 && <p className="side-empty">No projects match.</p>}
        {sideGroups(visible, view, machines, now).map((g) => {
          const items = g.items;
          return (
            <section key={g.id} className="side-group" aria-label={g.label || "Projects"}>
              {g.label && (
                <h2 className="side-group-head">
                  <span className="ellipsis">{g.label}</span>
                  <span className="mono">{items.length}</span>
                </h2>
              )}
              {items.map((p) => (
                <ProjectCard
                  key={p.id}
                  project={p}
                  bucket={sideBucket(p)}
                  showMachine={view.showMachine}
                  on={p.id === selectedId}
                  heat={heats[p.id] ?? 0}
                  now={now}
                  justIn={p.id === justIn}
                  unread={unread[p.id]}
                  open={Boolean(open[p.id])}
                  allRows={Boolean(allRows[p.id])}
                  renaming={renaming === p.id}
                  onSelect={() => onSelect(p.id)}
                  onToggle={() => setOpen((o) => ({ ...o, [p.id]: !o[p.id] }))}
                  onAllRows={() => setAllRows((o) => ({ ...o, [p.id]: !o[p.id] }))}
                  onOpenHelper={(helperId) => onOpenHelper(p.id, helperId)}
                  onStartRename={() => onStartRename(p.id)}
                  onRename={(name) => onRename(p.id, name)}
                  onMenu={(at) => {
                    hoverOut();
                    onMenu(p.id, at);
                  }}
                  onHoverIn={(el) => hoverIn(p.id, el)}
                  onHoverOut={hoverOut}
                />
              ))}
            </section>
          );
        })}
      </div>

        </>
      )}
      <SideFoot projects={work} machines={machines} filter={shownFilter} onFilter={setFilter} onAddMachine={onAddMachine} onSettings={onSettings} update={update} score={score} sound={sound} />

      {hovered && hover && <HoverCard project={hovered} heat={heats[hovered.id] ?? 0} now={now} access={access} top={hover.top} left={hover.left} />}
    </aside>
  );
}

function ProjectCard({
  project: p,
  bucket,
  showMachine,
  on,
  heat,
  now,
  justIn,
  open,
  allRows,
  renaming,
  onSelect,
  onToggle,
  onAllRows,
  onOpenHelper,
  onStartRename,
  onRename,
  onMenu,
  onHoverIn,
  onHoverOut,
  unread,
}: {
  project: Project;
  bucket: SideBucket;
  showMachine: boolean;
  unread?: AlertKind;
  on: boolean;
  heat: number;
  now: number;
  justIn: boolean;
  open: boolean;
  allRows: boolean;
  renaming: boolean;
  onSelect: () => void;
  onToggle: () => void;
  onAllRows: () => void;
  onOpenHelper: (helperId: string) => void;
  onStartRename: () => void;
  onRename: (name: string) => void;
  onMenu: (at: MenuAt) => void;
  onHoverIn: (el: HTMLElement) => void;
  onHoverOut: () => void;
}) {
  const rage = LEVELS[levelForHeat(heat)].color;
  const crew = liveCrew(p);
  const working = crew.filter((h) => h.status === "working").length;
  const failed = crew.filter((h) => h.status === "failed").length;
  const branch = branchOf(p);
  const wt = inWorktree(p);
  const expanded = open && crew.length > 0;
  const rows = allRows ? crew : crew.slice(0, ROWS_SHOWN);

  return (
    <div
      className={`side-card${on ? " on" : ""}${bucket === "idle" && !on ? " idle" : ""}${justIn ? " slidein" : ""}`}
      onMouseEnter={(e) => onHoverIn(e.currentTarget)}
      onMouseLeave={onHoverOut}
      // Clicking means the boss is busy with the card itself; the hover card waits until they point at it again.
      onMouseDown={onHoverOut}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onMenu({ x: e.clientX, y: e.clientY });
      }}
    >
      {renaming ? (
        <RenameField initial={p.renamed ? p.name : ""} placeholder={sessionTitle(p)} onDone={(name) => onRename(name && name !== p.name ? name : "")} />
      ) : (
        <button type="button" className="sc-head" aria-current={on} onClick={onSelect} onDoubleClick={onStartRename}>
          {unread && <span className={`unread-dot${unread === "needs" ? " needs" : ""}`} aria-label={unread === "needs" ? "Needs you" : "New"} />}
          <span className={`sc-title${p.fresh ? " draft" : ""}`}>
            {sessionTitle(p)}
            {p.fresh && !p.renamed && <WaveDots />}
          </span>
          <CardStatus project={p} bucket={bucket} rage={rage} now={now} />
        </button>
      )}
      <button type="button" className="sc-meta" aria-expanded={crew.length ? expanded : undefined} title={crew.length ? (expanded ? "Hide the helpers" : "Show the helpers") : undefined} onClick={crew.length ? onToggle : onSelect}>
        <span className="sc-where">
          <FolderMark name={p.noProject ? "" : folderName(p.root)} />
          <span className="sc-folder">{projectFolder(p)}</span>
          {branch && (
            <span className={`sc-branch${wt ? " wt" : ""}`} title={wt ? `Worktree on ${branch}` : `Branch ${branch}`}>
              <Stroke d={wt ? ICON.worktree : ICON.branch} size={11} width={2.2} />
              <span className="ellipsis mono">{branch}</span>
            </span>
          )}
          {(p.machine || showMachine) && <span className="sc-machine">@{p.machine?.name ?? "This PC"}</span>}
        </span>
        {crew.length > 0 && (
          <span className="sc-crew">
            <span className="sc-dots" aria-hidden>
              {crew.slice(0, DOTS_SHOWN).map((h) => (
                <span key={h.id} className={h.status === "working" ? "live" : ""} style={{ background: crewColor(h, rage), color: crewColor(h, rage) }} />
              ))}
            </span>
            <span className={!working && failed ? "bad" : ""}>{working ? `${working} working` : failed ? `${failed} failed` : `${crew.length} done`}</span>
          </span>
        )}
      </button>
      {expanded && (
        <div className="sc-rows msgin">
          {rows.map((h) => (
            <button
              key={h.id}
              type="button"
              className="sc-row"
              title={`${helperTag(h.badge)}: ${h.action ?? h.task}`}
              aria-label={`Helper ${h.badge}: ${h.task}, ${STATUS_WORD[h.status]}. Open their session`}
              onClick={() => onOpenHelper(h.id)}
            >
              <HelperAvatar badge={h.badge} status={h.status} rage={rage} size={15} look={h.look} />
              <span className="ellipsis grow">{h.task}</span>
              <span className="mono" style={{ color: crewColor(h, rage) }}>
                {crewWord(h, now)}
              </span>
            </button>
          ))}
          {crew.length > ROWS_SHOWN && (
            <button type="button" className="sc-more" onClick={onAllRows}>
              {allRows ? "Show less" : `+${crew.length - ROWS_SHOWN} more`}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function CardStatus({ project: p, bucket, rage, now }: { project: Project; bucket: SideBucket; rage: string; now: number }) {
  if (p.fresh) return null;
  const reply = lastReply(p);
  if (bucket === "working") {
    return (
      <span className="sc-status" style={{ color: rage }}>
        <Flame color={rage} size={12} />
        {reply?.startedAt !== undefined && <span className="mono">{minSec(now - reply.startedAt)}</span>}
      </span>
    );
  }
  if (bucket === "needs") {
    return (
      <span className="sc-status needs">
        <AngryFlame size={12} />
        Needs you
      </span>
    );
  }
  if (!reply?.done) return null;
  return (
    <span className="sc-status quiet">
      <StatusIcon status="done" rage={rage} size={12} />
      {reply.endedAt !== undefined && <span className="mono">{shortAgo(now - reply.endedAt)}</span>}
    </span>
  );
}

/** Everything about a project at a glance, while the pointer rests on its card. */
function HoverCard({ project: p, heat, now, access, top, left }: { project: Project; heat: number; now: number; access: Access; top: number; left: number }) {
  const rage = LEVELS[levelForHeat(heat)].color;
  const bucket = sideBucket(p);
  const crew = liveCrew(p);
  const working = crew.filter((h) => h.status === "working").length;
  const failed = crew.filter((h) => h.status === "failed").length;
  const reply = lastReply(p);
  const orders = p.messages.filter((m) => m.kind === "order").length;
  const last = lastOrder(p)?.words.trim().split("\n")[0];
  const branch = branchOf(p);
  const effort = EFFORTS.find((e) => e.id === p.effort)?.name ?? "default reasoning";
  const status = p.fresh
    ? { text: "Draft", color: "#857B6F" }
    : bucket === "working"
      ? { text: working ? `${working} helper${working === 1 ? "" : "s"} working` : "Foreman thinking", color: rage }
      : bucket === "needs"
        ? { text: failed ? `Needs you · ${failed} failed` : "Needs you · it hit an error", color: "#FF3D3D" }
        : reply?.done
          ? { text: "Done", color: ONLINE }
          : { text: "Idle", color: "#5A4F43" };
  const when =
    bucket === "working" && reply?.startedAt !== undefined
      ? `running ${minSec(now - reply.startedAt)}`
      : reply?.endedAt !== undefined
        ? now - reply.endedAt < 60_000
          ? "just now"
          : `${shortAgo(now - reply.endedAt)} ago`
        : "";
  const rows: { key: string; value: ReactNode; mono?: boolean }[] = [
    { key: "Project", value: projectFolder(p) },
    { key: "Folder", value: p.noProject ? "—" : p.root ? (p.machine ? p.root : homePath(p.root)) : "not picked yet", mono: true },
    { key: "Branch", value: branch ? `${branch} · ${inWorktree(p) ? "worktree" : "checkout"}` : "—", mono: true },
    { key: "Machine", value: p.machine ? `${p.machine.name} (${p.machine.host})` : "This PC" },
    {
      key: "Foreman",
      value: <span style={{ color: PROVIDERS[p.provider].color }}>{[p.bot || p.team ? p.foreman?.badge : undefined, PROVIDERS[p.provider].label, modelName(p), effort].filter(Boolean).join(" · ")}</span>,
    },
    { key: "Access", value: <span className={access.danger ? "err" : ""}>{access.name}</span> },
    { key: "Orders", value: orders ? `${orders}${last ? ` · last “${last}”` : ""}` : "none yet" },
    { key: "Tokens", value: compactNumber(projectTokens(p).total), mono: true },
  ];
  return (
    <div className="hover-card pop" role="tooltip" style={{ top, left }}>
      <div className="hc-head">
        <div className="hc-line">
          <span className="hc-dot" style={{ background: status.color, boxShadow: `0 0 6px ${status.color}` }} />
          <span className="hc-status" style={{ color: status.color }}>
            {status.text}
          </span>
          <span className="grow" />
          <span className="mono hc-when">{when}</span>
        </div>
        <div className="hc-title">{sessionTitle(p)}</div>
      </div>
      <div className="hc-rows">
        {rows.map((r) => (
          <div key={r.key} className="hc-row">
            <span className="hc-key">{r.key}</span>
            <span className={r.mono ? "mono" : ""}>{r.value}</span>
          </div>
        ))}
      </div>
      {crew.length > 0 && (
        <div className="hc-crew">
          <span className="hc-crew-head">Helpers · {crew.length}</span>
          {crew.slice(0, ROWS_SHOWN).map((h) => (
            <div key={h.id} className="hc-helper">
              <span className="hc-dot small" style={{ background: crewColor(h, rage) }} />
              <span className="ellipsis grow">{h.task}</span>
              <span className="mono" style={{ color: crewColor(h, rage) }}>
                {crewWord(h, now)}
              </span>
            </div>
          ))}
          {crew.length > ROWS_SHOWN && <span className="hc-when">+{crew.length - ROWS_SHOWN} more</span>}
        </div>
      )}
    </div>
  );
}

/** Machines (this PC and the ssh ones, each a filter for the list above), then Settings. */
function SideFoot({
  projects,
  machines,
  filter,
  onFilter,
  onAddMachine,
  onSettings,
  update,
  score,
  sound,
}: {
  projects: Project[];
  machines: Machine[];
  filter: MachineFilter;
  onFilter: (f: MachineFilter) => void;
  onAddMachine: () => void;
  onSettings: () => void;
  update?: { version: string; onOpen: () => void };
  /** Your score, rank and achievements, above Settings. */
  score: ReactNode;
  sound: { on: boolean; onToggle: () => void };
}) {
  const [open, setOpen] = useState(false);
  const foot = useRef<HTMLDivElement>(null);
  const checks = useMachineChecks(open ? machines : []);
  const count = (id: string) => projects.filter((p) => machineOf(p) === id).length;
  const projectsText = (n: number) => `${n} project${n === 1 ? "" : "s"}`;
  const pick = (id: MachineFilter) => {
    onFilter(id);
    setOpen(false);
  };
  const current = filter === THIS_PC ? "This PC" : machines.find((m) => m.id === filter)?.name ?? "All machines";
  const currentCount = filter === "all" ? projects.length : count(filter);

  // The menu closes on a click anywhere else, or Escape.
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!(e.target instanceof Node && foot.current?.contains(e.target))) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("pointerdown", away);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("pointerdown", away);
      window.removeEventListener("keydown", key);
    };
  }, [open]);

  return (
    <div className="side-foot" ref={foot}>
      {open && (
        <div className="mach-menu msgin" role="menu" aria-label="Show projects on">
          <MachineRow name="All machines" detail={projectsText(projects.length)} kind="" icon={ICON.server} dot="" on={filter === "all"} onClick={() => pick("all")} />
          <MachineRow name="This PC" detail={`${OS_NAME} · ${projectsText(count(THIS_PC))}`} kind="Local" icon={MONITOR} dot={ONLINE} on={filter === THIS_PC} onClick={() => pick(THIS_PC)} />
          {machines.map((m) => {
            const c = checks[m.id];
            const dot = c?.state === "online" ? ONLINE : c?.state === "offline" ? "#FF6B57" : c?.state === "checking" ? "#F5C542" : "#5A4F43";
            const state = c?.state === "offline" ? "Offline" : c?.state === "checking" ? "Checking…" : m.host;
            return (
              <MachineRow
                key={m.id}
                name={m.name}
                detail={`${state} · ${projectsText(count(m.id))}`}
                tip={c?.state === "offline" && c.detail ? `${m.host}: ${c.detail}` : undefined}
                kind="SSH"
                icon={ICON.server}
                dot={dot}
                faded={c?.state === "offline"}
                on={filter === m.id}
                onClick={() => pick(m.id)}
              />
            );
          })}
          <span className="menu-gap" role="separator" />
          <button type="button" role="menuitem" className="menu-item mach-add" onClick={() => (setOpen(false), onAddMachine())}>
            <Stroke d={PLUS} size={13} width={2.2} />
            Add a machine
          </button>
        </div>
      )}
      <button type="button" className={`mach-switch${open ? " open" : ""}`} aria-haspopup="menu" aria-expanded={open} title="Show the projects on one machine, or on all of them" onClick={() => setOpen(!open)}>
        <span className="sm-icon">
          <Stroke d={filter === THIS_PC ? MONITOR : ICON.server} size={14} />
        </span>
        <span className="sm-text">
          <span className="sm-name">{current}</span>
          <span className="sm-detail">{projectsText(currentCount)}</span>
        </span>
        <span className="chev" style={{ transform: open ? "rotate(-90deg)" : "rotate(90deg)" }}>
          <Stroke d={ICON.chevron} size={9} width={3.2} />
        </span>
      </button>
      {score}
      <div className="side-bottom">
        <button type="button" className="side-settings" onClick={onSettings}>
          <Stroke d={ICON.gear} size={15} />
          Settings
        </button>
        <button type="button" className="icon-btn ghost side-sound" aria-pressed={sound.on} aria-label={sound.on ? "Sound on" : "Sound off"} title={sound.on ? "Sound on" : "Sound off"} onClick={sound.onToggle}>
          <Stroke d={sound.on ? ICON.soundOn : ICON.soundOff} size={16} />
        </button>
        {update && (
          <button type="button" className="side-update" title={`Sweatshop ${update.version} is out. Install it from Settings.`} onClick={update.onOpen}>
            Update to {update.version}
          </button>
        )}
      </div>
    </div>
  );
}

/** Bots busy right now: in their own chat, as a team's PM, or on a task for one. */
function busyBots(projects: Project[], roster: Bot[]): Set<string> {
  const busy = new Set<string>();
  const byName = new Map(roster.map((b) => [b.name, b.id]));
  for (const p of projects) {
    const running = runningReply(p);
    if (!running) continue;
    if (p.bot) busy.add(p.bot);
    if (p.team) busy.add(p.team.pm);
    for (const h of running.crew) {
      const id = h.look && h.status === "working" ? byName.get(h.badge) : undefined;
      if (id) busy.add(id);
    }
  }
  return busy;
}

function BusyCount({ n }: { n: number }) {
  return n ? <span className="side-tab-count">{n}</span> : null;
}

const BOT_GROUPS: { id: Bot["status"]; label: string }[] = [
  { id: "bench", label: "On the bench" },
  { id: "hire", label: "Idle" },
  { id: "fired", label: "Fired" },
];

function BotsTab({
  projects,
  selectedId,
  roster,
  onChat,
  onHall,
  onBuild,
  onMenu,
  onHoverOut,
  unread,
}: {
  projects: Project[];
  selectedId?: string;
  unread: Record<string, AlertKind>;
  roster: Bot[];
  onChat: (botId: string) => void;
  onHall: () => void;
  onBuild: () => void;
  onMenu: (botId: string, at: MenuAt) => void;
  onHoverOut: () => void;
}) {
  const busy = busyBots(projects, roster);
  const selectedBot = projects.find((p) => p.id === selectedId)?.bot;
  return (
    <>
      <div className="side-top">
        <button type="button" className="side-new" onClick={onBuild}>
          <Stroke d={PLUS} size={14} width={2.2} />
          Build a bot
        </button>
        <button type="button" className="side-icon" aria-label="Open the Break Room" title="Break Room" onClick={onHall}>
          <Stroke d={ICON.floor} size={14} width={2.2} />
        </button>
      </div>
      <div className="scrolly side-scroll" onScroll={onHoverOut}>
        {roster.length === 0 && <p className="side-empty">No bots. Build one.</p>}
        {BOT_GROUPS.map((g) => {
          const items = roster.filter((b) => b.status === g.id);
          if (!items.length) return null;
          return (
            <section key={g.id} className="side-group" aria-label={g.label}>
              <h2 className="side-group-head">
                {g.label}
                <span className="mono">{items.length}</span>
              </h2>
              {items.map((b) => {
                const chat = projects.find((p) => p.bot === b.id);
                const said = chat && lastReply(chat)?.text.trim().split("\n")[0];
                const fresh = chat && unread[chat.id];
                return (
                  <button
                    key={b.id}
                    type="button"
                    className={`bot-row${selectedBot === b.id ? " on" : ""}${b.status === "fired" ? " fired" : ""}`}
                    title={b.status === "fired" ? `${b.name} is fired. Rehire them to chat.` : `Chat with ${b.name}`}
                    onClick={() => onChat(b.id)}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      onMenu(b.id, { x: e.clientX, y: e.clientY });
                    }}
                  >
                    <span className="bot-row-face">
                      <BotPortrait look={b.look} size={42} />
                      {busy.has(b.id) && <span className="bot-row-dot" aria-label="Busy" />}
                    </span>
                    <span className="col gap2 grow minw0">
                      <span className="row gap6 minw0">
                        {fresh && <span className={`unread-dot${fresh === "needs" ? " needs" : ""}`} aria-label="New" />}
                        <span className="strong ellipsis">{b.name}</span>
                        <span className="tiny" style={{ color: TAG_COLOR[b.tag] }}>
                          {b.tag}
                        </span>
                      </span>
                      <span className="tiny dim2 ellipsis">{busy.has(b.id) ? "Working…" : said || (b.status === "fired" ? BOT_STATUS.fired : b.line)}</span>
                    </span>
                  </button>
                );
              })}
            </section>
          );
        })}
      </div>
    </>
  );
}

function MachineRow({
  name,
  detail,
  tip,
  kind,
  icon,
  dot,
  faded,
  on,
  onClick,
}: {
  name: string;
  detail: string;
  tip?: string;
  kind: string;
  icon: string;
  dot: string;
  faded?: boolean;
  on: boolean;
  onClick: () => void;
}) {
  return (
    <button type="button" role="menuitemradio" className={`side-machine${on ? " on" : ""}${faded ? " faded" : ""}`} aria-checked={on} title={tip} onClick={onClick}>
      <span className="sm-icon">
        <Stroke d={icon} size={14} />
        {dot && <span className="sm-dot" style={{ background: dot, boxShadow: dot === ONLINE ? `0 0 6px ${dot}` : "none" }} />}
      </span>
      <span className="sm-text">
        <span className="sm-name">{name}</span>
        <span className="sm-detail">{detail}</span>
      </span>
      <span className="mono sm-kind">{kind}</span>
    </button>
  );
}

/** Asks each ssh machine whether it answers when the list opens, and again once the answer is a couple of minutes old. */
function useMachineChecks(machines: Machine[]): Record<string, Check> {
  const [checks, setChecks] = useState<Record<string, Check>>({});
  const asked = useRef<Record<string, number>>({});
  const list = useRef(machines);
  list.current = machines;
  // The machines' addresses, not the array's identity, decide when to ask.
  const addresses = machines.map((m) => `${m.id}@${m.host}:${m.port ?? ""}`).join(",");
  useEffect(() => {
    const now = Date.now();
    for (const m of list.current) {
      const key = `${m.id}@${m.host}:${m.port ?? ""}`;
      if (now - (asked.current[key] ?? 0) < CHECK_TTL_MS) continue;
      asked.current[key] = now;
      setChecks((c) => ({ ...c, [m.id]: { state: "checking" } }));
      machineCheck(m.host, m.port).then(
        (s) => setChecks((c) => ({ ...c, [m.id]: { state: s.reachable ? "online" : "offline", detail: s.detail ?? undefined } })),
        (e: unknown) => setChecks((c) => ({ ...c, [m.id]: { state: "offline", detail: errorText(e) } })),
      );
    }
  }, [addresses]);
  return checks;
}

/** Edits a session's name in place: Enter or leaving the field keeps it, Escape drops it. */
function RenameField({ initial, placeholder, onDone }: { initial: string; placeholder: string; onDone: (name: string) => void }) {
  const [name, setName] = useState(initial);
  const done = useRef(false);
  const finish = (value: string) => {
    if (done.current) return;
    done.current = true;
    onDone(value);
  };
  return (
    <input
      className="rename-field"
      aria-label="Session name"
      placeholder={placeholder}
      autoFocus
      value={name}
      maxLength={MAX_NAME}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => setName(e.target.value)}
      onBlur={() => finish(name.trim())}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") {
          e.stopPropagation();
          finish("");
        }
      }}
    />
  );
}

/** Three dots rising one after another, so a draft reads as still being written. */
function WaveDots() {
  return (
    <span className="wave-dots" aria-hidden>
      <span>.</span>
      <span>.</span>
      <span>.</span>
    </span>
  );
}

/** How the project list is grouped and sorted, behind the button beside search. */
function ViewMenu({ view, open, onOpen, onView }: { view: SideView; open: boolean; onOpen: (open: boolean) => void; onView: (view: SideView) => void }) {
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const shut = (e: PointerEvent) => {
      if (!(e.target instanceof Node) || !box.current?.contains(e.target)) onOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onOpen(false);
    window.addEventListener("pointerdown", shut);
    window.addEventListener("keydown", esc);
    return () => {
      window.removeEventListener("pointerdown", shut);
      window.removeEventListener("keydown", esc);
    };
  }, [open, onOpen]);
  const changed = view.group !== "status" || view.sort !== "recent" || view.showMachine;
  return (
    <span className="view-wrap" ref={box}>
      <button type="button" className={`side-icon${open || changed ? " on" : ""}`} aria-label="Group and sort" aria-expanded={open} title="Group and sort" onClick={() => onOpen(!open)}>
        <Stroke d={SLIDERS} size={14} width={2.2} />
      </button>
      {open && (
        <div className="pop-menu view-menu" role="dialog" aria-label="Group and sort">
          <span className="menu-label">Group by</span>
          <div className="view-chips" role="radiogroup" aria-label="Group by">
            {GROUP_BYS.map((g) => (
              <button key={g.id} type="button" role="radio" aria-checked={view.group === g.id} className={view.group === g.id ? "on" : ""} onClick={() => onView({ ...view, group: g.id })}>
                {g.name}
              </button>
            ))}
          </div>
          <span className="menu-label">Sort by</span>
          <div className="view-chips" role="radiogroup" aria-label="Sort by">
            {SORT_BYS.map((o) => (
              <button key={o.id} type="button" role="radio" aria-checked={view.sort === o.id} className={view.sort === o.id ? "on" : ""} onClick={() => onView({ ...view, sort: o.id })}>
                {o.name}
              </button>
            ))}
          </div>
          <div className="view-switch">
            <span className="col gap2 grow">
              <span className="strong">Show the machine</span>
              <span className="tiny dim">On every card, This PC too.</span>
            </span>
            <Switch on={view.showMachine} label="Show the machine on every card" onChange={() => onView({ ...view, showMachine: !view.showMachine })} />
          </div>
        </div>
      )}
    </span>
  );
}
