import { useEffect, useRef, useState } from "react";
import { currentShift, elapsed, STATUS_COLOR, STATUS_WORD } from "../lib/crew";
import { isBusy, projectLabel } from "../lib/floor";
import { levelForHeat } from "../lib/heat";
import { shortPaths } from "../lib/format";
import { LEVELS } from "../lib/rage";
import type { Project } from "../lib/types";
import { AngryFlame, Flame, GreyFlame, Hat, StatusIcon } from "./Icons";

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
  onRename,
  onClose,
}: {
  projects: Project[];
  selectedId?: string;
  heats: Record<string, number>;
  now: number;
  justIn?: string;
  onSelect: (id: string) => void;
  onNew: () => void;
  onOpenHelper: (projectId: string, helperId: string) => void;
  onRename: (projectId: string, name: string) => void;
  onClose: (projectId: string) => void;
}) {
  const [more, setMore] = useState<Record<string, boolean>>({});
  const [menu, setMenu] = useState<{ id: string; x: number; y: number }>();
  const [renaming, setRenaming] = useState<string>();

  useEffect(() => {
    if (!menu) return;
    const shut = () => setMenu(undefined);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && shut();
    window.addEventListener("pointerdown", shut);
    window.addEventListener("blur", shut);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", shut);
      window.removeEventListener("blur", shut);
      window.removeEventListener("keydown", onKey);
    };
  }, [menu]);

  const menuProject = menu && projects.find((p) => p.id === menu.id);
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
                setMenu({ id: p.id, x: e.clientX, y: e.clientY });
              }}
            >
              {renaming === p.id ? (
                <RenameField
                  initial={p.fresh && !p.root && !p.noProject && !p.renamed ? "" : p.name}
                  onDone={(name) => {
                    setRenaming(undefined);
                    if (name && name !== p.name) onRename(p.id, name);
                  }}
                />
              ) : (
              <button type="button" className="floor-name" aria-current={on} onClick={() => onSelect(p.id)} onDoubleClick={() => setRenaming(p.id)}>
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
                <button type="button" className="foreman-row" onClick={() => onSelect(p.id)}>
                  <Hat provider={p.provider} size={18} eyes={false} />
                  <span className={`strong small nowrap${sos ? " sos" : ""}`} title={sos ? "Tapping on the desk: ...---..." : undefined}>
                    {p.foreman ? `Foreman ${p.foreman.badge}` : "No foreman"}
                  </span>
                  <span className="mono tiny dim ellipsis">
                    {p.noProject ? "no project" : p.isRepo ? `⑂ ${p.branch.mode === "stay" ? p.currentBranch ?? "" : p.branch.branch}` : ""}
                  </span>
                </button>
                {crew.length > 0 ? (
                  <div className="tree">
                    {shown.map((h) => (
                      <button key={h.id} type="button" className="tree-row" title={h.result ?? (h.action ? shortPaths(h.action, p.folder) : h.task)} aria-label={`Helper ${h.badge}: ${h.task}, ${STATUS_WORD[h.status]}`} onClick={() => onOpenHelper(p.id, h.id)}>
                        <span className="ico14">
                          <StatusIcon status={h.status} rage={rage} size={14} />
                        </span>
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
                ) : p.fresh ? (
                  <span className="tree small dim draft-line ellipsis">{p.draft?.trim() ? `“${p.draft.trim().split("\n")[0]}”` : "Not sent yet"}</span>
                ) : (
                  <span className="tree small dim">No helpers yet</span>
                )}
              </div>
            </div>
          );
        })}
      </div>
      {menu && menuProject && (
        <div
          role="menu"
          aria-label={`${projectLabel(menuProject)} actions`}
          className="pop-menu context-menu"
          style={{ left: Math.min(menu.x, window.innerWidth - 200), top: Math.min(menu.y, window.innerHeight - 120) }}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <button
            role="menuitem"
            type="button"
            className="menu-item"
            autoFocus
            onClick={() => {
              setMenu(undefined);
              setRenaming(menuProject.id);
            }}
          >
            Rename
          </button>
          <button
            role="menuitem"
            type="button"
            className="menu-item danger"
            onClick={() => {
              setMenu(undefined);
              onClose(menuProject.id);
            }}
          >
            {menuProject.fresh ? "Discard draft" : "Close"}
          </button>
        </div>
      )}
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
