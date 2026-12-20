import { useEffect, useState, type ReactNode } from "react";
import { showCombo } from "../../shared/keys";
import { ICON, Stroke } from "../../shared/ui/Icons";
import type { Machine, Project } from "../../shared/types";
import type { MenuAt } from "../../shared/ui/ContextMenu";
import type { AlertKind } from "../alerts/notify";
import { Hint } from "../onboarding/Hint";
import { BotsTab, type BotsProps } from "./BotsTab";
import { busyBots } from "./cards";
import { sideBucket } from "./floor";
import { HoverCard, useHoverCard, type Access } from "./HoverCard";
import { ProjectCard } from "./ProjectCard";
import { NewButton, SideSection, UnreadDot } from "./SideBits";
import { inFilter, liveFilter, SideFoot, type MachineFilter } from "./SideFoot";
import { sideGroups, type SideView } from "./sideView";
import { ViewMenu } from "./ViewMenu";

type Tab = "projects" | "bots" | "factory";
type Flags = Record<string, boolean>;

const flip = (id: string) => (flags: Flags) => ({ ...flags, [id]: !flags[id] });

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
  view,
  onView,
  update,
  bots,
  unread,
  factory,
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
  /** Your score, rank and achievements, just above the machine switch. */
  score: ReactNode;
  /** How the project list is grouped and sorted. */
  view: SideView;
  onView: (view: SideView) => void;
  /** A newer Sweatshop, waiting to be installed from Settings. */
  update?: { version: string; onOpen: () => void };
  /** Projects and bot chats that finished or need the boss since they last looked. */
  unread: Record<string, AlertKind>;
  /** The Bots tab: the roster, each bot's chat, and the doors to the Break Room. */
  bots: BotsProps;
  /** The Factory tab: its list, its badges, and whether the floor fills the main pane. */
  factory: { list: ReactNode; waiting: number; running: number; showing: boolean; onTab: () => void };
}) {
  const selected = projects.find((p) => p.id === selectedId);
  const [tab, setTab] = useState<Tab>(selected?.bot ? "bots" : "projects");
  // Opening a bot's chat from anywhere shows the Bots tab; opening a project shows Projects.
  useEffect(() => {
    if (selected && !factory.showing) setTab(selected.bot ? "bots" : "projects");
  }, [selected?.id, selected?.bot, factory.showing]); // the whole project changes on every event; only a new selection should switch tabs
  useEffect(() => {
    if (factory.showing) setTab("factory");
  }, [factory.showing]);
  const [viewing, setViewing] = useState(false);
  const [filter, setFilter] = useState<MachineFilter>("all");
  const [open, setOpen] = useState<Flags>({});
  const [allRows, setAllRows] = useState<Flags>({});
  const hover = useHoverCard();
  const shownFilter = liveFilter(filter, machines);

  const work = projects.filter((p) => !p.bot);
  const visible = work.filter((p) => inFilter(p, shownFilter));
  const unreadWhere = (bot: boolean) => Object.keys(unread).some((id) => projects.find((p) => p.id === id && Boolean(p.bot) === bot));
  const hovered = hover.hover && !renaming && projects.find((p) => p.id === hover.hover?.id);

  return (
    <aside className="side" aria-label="Sidebar">
      <div className="side-tabs" role="tablist" aria-label="Sidebar">
        <SideTab on={tab === "projects"} icon={ICON.folder} label="Projects" unread={unreadWhere(false)} onClick={() => setTab("projects")} />
        <SideTab on={tab === "bots"} icon={ICON.bot} label="Bots" unread={unreadWhere(true)} busy={busyBots(projects, bots.roster).size} onClick={() => setTab("bots")} />
        <SideTab
          on={tab === "factory"}
          icon={ICON.factory}
          label="Factory"
          unread={false}
          needs={factory.waiting}
          busy={factory.running}
          onClick={() => {
            setTab("factory");
            factory.onTab();
          }}
        />
        <Hint id="bots" ready={tab === "bots"} place="below">
          Bots are characters who remember you. Chat with one, put a few on a team, or build your own in the Break Room.
        </Hint>
        <Hint id="menu" ready={tab === "projects" && work.some((p) => p.messages.some((m) => m.kind === "reply" && m.done))} place="below">
          Right-click a project in this list to rename it, fire its foreman or close it.
        </Hint>
      </div>
      {tab === "factory" ? (
        factory.list
      ) : tab === "bots" ? (
        <BotsTab projects={projects} selectedId={selectedId} {...bots} unread={unread} onHoverOut={hover.hide} />
      ) : (
        <>
          <div className="side-top">
            <NewButton title={`New project (${showCombo(newKey)})`} onClick={onNew}>
              New project
            </NewButton>
            <ViewMenu view={view} open={viewing} onOpen={setViewing} onView={onView} />
          </div>
          <div className="scrolly side-scroll" onScroll={hover.hide}>
            {work.length === 0 && <p className="side-empty">No projects yet.</p>}
            {work.length > 0 && visible.length === 0 && <p className="side-empty">No projects on this machine.</p>}
            {sideGroups(visible, view, machines, now).map((g) => (
              <SideSection key={g.id} label={g.label || "Projects"} head={g.label && <span className="ellipsis">{g.label}</span>} count={g.items.length}>
                {g.items.map((p) => (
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
                    onToggle={() => setOpen(flip(p.id))}
                    onAllRows={() => setAllRows(flip(p.id))}
                    onOpenHelper={(helperId) => onOpenHelper(p.id, helperId)}
                    onStartRename={() => onStartRename(p.id)}
                    onRename={(name) => onRename(p.id, name)}
                    onMenu={(at) => {
                      hover.hide();
                      onMenu(p.id, at);
                    }}
                    onHoverIn={(el) => hover.show(p.id, el)}
                    onHoverOut={hover.hide}
                  />
                ))}
              </SideSection>
            ))}
          </div>
        </>
      )}
      <SideFoot projects={work} machines={machines} filter={shownFilter} onFilter={setFilter} onAddMachine={onAddMachine} onSettings={onSettings} update={update} score={score} />
      {hovered && hover.hover && <HoverCard project={hovered} heat={heats[hovered.id] ?? 0} now={now} access={access} top={hover.hover.top} left={hover.hover.left} />}
    </aside>
  );
}

/** A sidebar tab: its icon always, its name only while it's the open one. `needs` is a red count, `busy` a copper one. */
function SideTab({ on, icon, label, unread, needs, busy, onClick }: { on: boolean; icon: string; label: string; unread: boolean; needs?: number; busy?: number; onClick: () => void }) {
  return (
    <button type="button" role="tab" aria-selected={on} aria-label={label} title={label} className={on ? "on" : ""} onClick={onClick}>
      <Stroke d={icon} size={14} width={2} />
      {on && label}
      {needs ? <span className="side-tab-count needs">{needs}</span> : busy ? <span className="side-tab-count">{busy}</span> : null}
      {unread && <UnreadDot label="Unread" />}
    </button>
  );
}
