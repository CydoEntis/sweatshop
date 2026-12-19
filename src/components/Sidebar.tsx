import { useRef, useState } from "react";
import { currentShift, elapsed, STATUS_COLOR, STATUS_WORD } from "../lib/crew";
import { isBusy, projectLabel } from "../lib/floor";
import { levelForHeat } from "../lib/heat";
import { homePath, shortPaths } from "../lib/format";
import { LEVELS } from "../lib/rage";
import type { Project } from "../lib/types";
import type { MenuAt } from "./ContextMenu";
import { AngryFlame, Flame, GreyFlame, Hat, ICON, PROVIDERS, StatusIcon, Stroke } from "./Icons";
import { helperTag } from "../lib/names";

const ROWS_SHOWN = 5;
const SOS_AFTER = 10;
const MAX_NAME = 60;

type FloorStatus = { word: string; color: string; icon: "flame" | "grey" | "angry" | "done" };

function floorStatus(project: Project, heat: number): FloorStatus {
  if (project.fresh) return { word: "draft", color: "#857B6F", icon: "grey" };
  const shift = currentShift(project);
  const rage = LEVELS[levelForHeat(heat)].color;
  if (isBusy(project)) return { word: "working", color: rage, icon: "flame" };
  if (shift?.crew.some((h) => h.outcome === "failed" && h.status !== "slipped") || shift?.error)
    return { word: "needs you", color: "#FF6B57", icon: "angry" };
  if (shift?.crew.some((h) => h.outcome === "done")) return { word: "done", color: "#6FD6A8", icon: "done" };
  return { word: "idle", color: "#857B6F", icon: "grey" };
}

export function Sidebar({
  projects,
  selectedId,
  heats,
  now,
  justIn,
  onSelect,
  onNew,
  onOpenHelper,
  renaming,
  onStartRename,
  onRename,
  onMenu,
  machines,
  onMachines,
  onSettings,
}: {
  projects: Project[];
  selectedId?: string;
  heats: Record<string, number>;
  now: number;
  justIn?: string;
  onSelect: (id: string) => void;
  onNew: () => void;
  onOpenHelper: (projectId: string, helperId: string) => void;
  /** The project whose name is being edited in place. */
  renaming?: string;
  onStartRename: (projectId: string) => void;
  /** Called with "" when the edit is dropped. */
  onRename: (projectId: string, name: string) => void;
  onMenu: (projectId: string, at: MenuAt) => void;
  machines: number;
  onMachines: () => void;
  onSettings: () => void;
}) {
  const [more, setMore] = useState<Record<string, boolean>>({});
  return (
    <aside className="side" aria-label="Projects">
      <div className="scrolly side-scroll">
        <div className="side-head">
          <h2>Projects</h2>
          <button type="button" className="plus" aria-label="New project" title="New project" onClick={onNew}>
            +
          </button>
        </div>
        {projects.length === 0 && <p className="dim small pad">No projects yet.</p>}
        {projects.map((p) => {
          const heat = heats[p.id] ?? 0;
          const rage = LEVELS[levelForHeat(heat)].color;
          const on = p.id === selectedId;
          const status = floorStatus(p, heat);
          const crew = (currentShift(p)?.crew ?? []).filter((h) => h.status !== "slipped");
          const shown = more[p.id] ? crew : crew.slice(0, ROWS_SHOWN);
          const sos = (p.foreman?.shouts ?? 0) >= SOS_AFTER;
          return (
            <div
              key={p.id}
              className={`floor-item${on ? " on" : ""}${p.id === justIn ? " slidein" : ""}${p.fresh ? " draft" : ""}`}
              style={{ borderLeftColor: on ? rage : "transparent", background: on ? `linear-gradient(90deg, ${rage}14, #0C0A0900 85%)` : undefined }}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onMenu(p.id, { x: e.clientX, y: e.clientY });
              }}
            >
              {renaming === p.id ? (
                <RenameField
                  initial={p.fresh && !p.root && !p.noProject && !p.renamed ? "" : p.name}
                  onDone={(name) => onRename(p.id, name && name !== p.name ? name : "")}
                />
              ) : (
              <button type="button" className="floor-name" aria-current={on} onClick={() => onSelect(p.id)} onDoubleClick={() => onStartRename(p.id)}>
                <span className="disp it name ellipsis">{projectLabel(p)}</span>
                <span className="status" title={`Status: ${status.word}`}>
                  <span style={{ color: status.color }}>{status.word}</span>
                  {status.icon === "flame" && <Flame color={rage} size={18} />}
                  {status.icon === "grey" && <GreyFlame size={18} />}
                  {status.icon === "angry" && <AngryFlame size={18} />}
                  {status.icon === "done" && <StatusIcon status="done" rage={rage} size={16} />}
                </span>
              </button>
              )}
              <div className="floor-body">
                <button type="button" className="card-meta" onClick={() => onSelect(p.id)}>
                  <span className="foreman-row">
                    <Hat provider={p.provider} size={18} eyes={false} />
                    <span className={`strong small nowrap${sos ? " sos" : ""}`} title={sos ? "Tapping on the desk: ...---..." : undefined}>
                      {p.foreman ? `Foreman ${p.foreman.badge}` : "No foreman"}
                    </span>
                    <span className="tiny dim nowrap">{PROVIDERS[p.provider].label}</span>
                  </span>
                  <Place project={p} />
                </button>
                {p.fresh && <span className="tree small dim draft-line ellipsis">{p.draft?.trim() ? `“${p.draft.trim().split("\n")[0]}”` : "Not sent yet"}</span>}
                {crew.length > 0 && (
                  <div className="tree">
                    {shown.map((h) => (
                      <button key={h.id} type="button" className="tree-row" title={h.result ?? (h.action ? shortPaths(h.action, p.folder) : h.task)} aria-label={`Helper ${h.badge}: ${h.task}, ${STATUS_WORD[h.status]}`} onClick={() => onOpenHelper(p.id, h.id)}>
                        <span className="ico14">
                          <StatusIcon status={h.status} rage={rage} size={14} />
                        </span>
                        <span className="tiny dim nowrap">{helperTag(h.badge)}</span>
                        <span className="ellipsis grow">{h.task}</span>
                        <span className="mono tiny" style={{ color: STATUS_COLOR[h.status] }}>
                          {h.status === "working" ? elapsed(h, now) : STATUS_WORD[h.status]}
                        </span>
                      </button>
                    ))}
                    {crew.length > ROWS_SHOWN && (
                      <button type="button" className="link small" onClick={() => setMore({ ...more, [p.id]: !more[p.id] })}>
                        {more[p.id] ? "Show fewer" : `+${crew.length - ROWS_SHOWN} more`}
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
      <div className="side-foot">
        <button type="button" className="side-btn grow" title="Machines you reach with ssh" onClick={onMachines}>
          <Stroke d={ICON.server} size={15} />
          <span>Machines</span>
          {machines > 0 ? <span className="tiny dim">{machines}</span> : <span className="tiny dim">add one</span>}
        </button>
        <button type="button" className="side-btn icon" aria-label="Settings" title="Settings" onClick={onSettings}>
          <Stroke d={ICON.gear} size={16} />
        </button>
      </div>
    </aside>
  );
}

/** Edits a project's name in place: Enter or leaving the field keeps it, Escape drops it. */
function RenameField({ initial, onDone }: { initial: string; onDone: (name: string) => void }) {
  const [name, setName] = useState(initial);
  const done = useRef(false);
  const finish = (value: string) => {
    if (done.current) return;
    done.current = true;
    onDone(value);
  };
  return (
    <input
      className="rename-field disp it"
      aria-label="Project name"
      placeholder="Name this project"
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

/** Where the project runs: its folder (or no folder), branch, and whether it is a worktree. */
function Place({ project }: { project: Project }) {
  if (project.noProject) return <span className="place tiny dim">No project · just chat</span>;
  if (!project.root) return <span className="place tiny dim">No folder picked yet</span>;
  const branch = project.isRepo ? (project.branch.mode === "stay" ? project.currentBranch : project.branch.branch || "new branch") : undefined;
  return (
    <span className="place tiny dim">
      {project.machine && (
        <span className="row gap4 nowrap machine-name" title={`On ${project.machine.host}, over ssh`}>
          <Stroke d={ICON.server} size={10} />
          {project.machine.name}
        </span>
      )}
      <span className="mono ellipsis" title={project.root}>
        {project.machine ? project.root : homePath(project.root)}
      </span>
      {branch && (
        <span className="row gap4 mono nowrap">
          <Stroke d={ICON.branch} size={10} />
          <span className="ellipsis">{branch}</span>
          {project.branch.worktree && project.branch.mode !== "stay" && <span className="tag">worktree</span>}
        </span>
      )}
    </span>
  );
}
