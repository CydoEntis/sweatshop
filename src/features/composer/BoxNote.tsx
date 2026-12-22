import { folderName, homePath } from "../../shared/format";
import type { Project } from "../../shared/types";
import { FolderMark, ICON, Stroke } from "../../shared/ui/Icons";
import { CrewMenu, type CrewChoice } from "./CrewMenu";

/** Under the box once the foreman clocked in: a passing note, or where the work happens and who runs it. */
export function BoxNote({ project, note, swarm, crew, crewOpen, onCrewOpen }: { project: Project; note?: string; swarm: number; crew?: CrewChoice; crewOpen: boolean; onCrewOpen: (open: boolean) => void }) {
  return (
    <div className="box-note">
      {note ? (
        <span className="ellipsis toast">{note}</span>
      ) : (
        <>
          <WorkingOn project={project} swarm={swarm} />
          {/* The plain crew is the default and says nothing; the chip appears once a bot team is on, to change or drop it. "Put a bot team on it…" is in the project menu. */}
          {crew?.team && (
            <span className="crew-note-wrap" data-menu>
              <button type="button" className={`crew-note${crewOpen ? " on" : ""}`} aria-expanded={crewOpen} title="Standard crew, or a bot team run by a PM bot" onClick={() => onCrewOpen(!crewOpen)}>
                {crew.label}
              </button>
              {crewOpen && (
                <div className="pop-menu chip-menu pi right">
                  <CrewMenu crew={crew} onDone={() => onCrewOpen(false)} />
                </div>
              )}
            </span>
          )}
        </>
      )}
    </div>
  );
}

/** Which agent, where, and on what branch. These are fixed for the project once it started. */
function WorkingOn({ project, swarm }: { project: Project; swarm: number }) {
  const where = project.bot ? `Chat with ${project.name}` : project.noProject ? "No project" : project.machine ? project.root : homePath(project.root);
  const branch = project.noProject || !project.isRepo ? undefined : project.branch.mode === "stay" ? project.currentBranch : project.branch.branch;
  const worktree = project.branch.worktree && project.branch.mode !== "stay";
  return (
    <span className="working-on ellipsis">
      {project.machine && (
        <>
          <span className="row gap4 machine-name" title={`On ${project.machine.host}, over ssh`}>
            <Stroke d={ICON.server} size={11} />
            {project.machine.name}
          </span>
          <Sep />
        </>
      )}
      <span className="row gap4 minw0">
        <FolderMark name={project.noProject ? "" : folderName(project.root)} />
        <span className="mono ellipsis">{where}</span>
      </span>
      {branch && (
        <>
          <Sep />
          <span className={`row gap4 mono${worktree ? " wt-branch" : ""}`} title={worktree ? `Worktree on ${branch}` : `Branch ${branch}`}>
            <Stroke d={worktree ? ICON.worktree : ICON.branch} size={11} />
            {branch}
          </span>
        </>
      )}
      {worktree && <span className="wt">worktree</span>}
      {swarm > 0 && <span className="swarm-note">· asking for {swarm} employees</span>}
    </span>
  );
}

const Sep = () => <span className="sep">·</span>;
