import { useRef, useState } from "react";
import { folderName, minSec, shortAgo } from "../../shared/format";
import type { Project } from "../../shared/types";
import type { MenuAt } from "../../shared/ui/ContextMenu";
import { AngryFlame, Flame, FolderMark, ICON, Stroke } from "../../shared/ui/Icons";
import { StatusIcon } from "../crew/Avatars";
import type { AlertKind } from "../alerts/notify";
import { levelForHeat } from "../rage/heat";
import { LEVELS } from "../rage/rage";
import { branchOf, inWorktree, projectFolder } from "./cards";
import { lastReply, sessionTitle, type SideBucket } from "./floor";
import { UnreadDot } from "./SideBits";

const MAX_NAME = 60;

export function ProjectCard({
  project: p,
  bucket,
  showMachine,
  on,
  heat,
  now,
  justIn,
  renaming,
  onSelect,
  onStartRename,
  onRename,
  onMenu,
  onHoverIn,
  onHoverOut,
  unread,
  pulls,
  onPulls,
}: {
  project: Project;
  bucket: SideBucket;
  showMachine: boolean;
  unread?: AlertKind;
  on: boolean;
  heat: number;
  now: number;
  justIn: boolean;
  renaming: boolean;
  onSelect: () => void;
  onStartRename: () => void;
  onRename: (name: string) => void;
  onMenu: (at: MenuAt) => void;
  onHoverIn: (el: HTMLElement) => void;
  onHoverOut: () => void;
  /** Its repo's open pull requests, red when one fails its checks. */
  pulls?: { open: number; failing: boolean };
  onPulls?: () => void;
}) {
  const rage = LEVELS[levelForHeat(heat)].color;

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
          {unread && <UnreadDot kind={unread} label={unread === "needs" ? "Needs you" : "New"} />}
          <span className={`sc-title${p.fresh ? " draft" : ""}`}>
            {sessionTitle(p)}
            {p.fresh && !p.renamed && <WaveDots />}
          </span>
          <CardStatus project={p} bucket={bucket} rage={rage} now={now} />
        </button>
      )}
      {/* Helpers show above the chat, not here: a card is one thing to click, the session. */}
      <button type="button" className={`sc-meta${pulls?.open ? " has-prs" : ""}`} onClick={onSelect}>
        <CardWhere project={p} showMachine={showMachine} />
      </button>
      {pulls && pulls.open > 0 && onPulls && (
        <button type="button" className={`sc-prs${pulls.failing ? " bad" : ""}`} title={`${pulls.open} open pull request${pulls.open === 1 ? "" : "s"}${pulls.failing ? ", some failing" : ""}`} onClick={onPulls}>
          <Stroke d={ICON.pull} size={11} width={2.2} />
          {pulls.open}
        </button>
      )}
    </div>
  );
}

function CardWhere({ project: p, showMachine }: { project: Project; showMachine: boolean }) {
  const branch = branchOf(p);
  const wt = inWorktree(p);
  return (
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
