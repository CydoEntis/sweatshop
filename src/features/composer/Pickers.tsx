import type { ReactNode } from "react";
import { homePath, worktreePreview } from "../../shared/format";
import type { BranchPlan, Machine, Project, SandboxMode } from "../../shared/types";
import { SANDBOX_MODES } from "../sandbox/sandbox";
import { SandboxMenu } from "../sandbox/SandboxMenu";
import { ICON, Stroke } from "../../shared/ui/Icons";
import { Switch } from "../settings/controls";
import { CrewMenu, type CrewChoice } from "./CrewMenu";
import { FolderMenu } from "./FolderMenu";
import { OptRow } from "./OptRow";

type ChipId = "folder" | "branch" | "sandbox" | "crew";

/** The branch name a new branch starts with, and a worktree turned on from "Stay" gets. */
const NEW_BRANCH = "sweat/new-work";

function folderLabel(project: Project, cloning: string | undefined): string {
  if (cloning) return `Cloning ${cloning}…`;
  if (project.noProject) return "No project";
  if (!project.root) return "Pick a project";
  return project.machine ? `${project.machine.name}: ${project.root}` : homePath(project.root);
}

function folderIcon(project: Project, cloning: string | undefined): string {
  if (cloning) return ICON.download;
  if (project.noProject) return ICON.lines;
  return project.machine ? ICON.server : ICON.folder;
}

const inWorktree = (plan: BranchPlan) => plan.worktree && plan.mode !== "stay";

function branchLabel(plan: BranchPlan, current: string): string {
  const name = plan.mode === "stay" ? current : plan.mode === "new" ? `new branch ${plan.branch || "…"}` : plan.branch || "pick a branch";
  return inWorktree(plan) ? `${name} · worktree` : name;
}

/** Folder, branch, sandbox and crew pickers above the message box of a project nobody started yet. */
export function Pickers({
  project,
  recent,
  open,
  onOpen,
  onFolder,
  onBrowse,
  onNoProject,
  onBranch,
  onSandbox,
  cloning,
  cloneInto,
  onClone,
  onCloneInto,
  machines,
  onAddMachine,
  crew,
}: {
  project: Project;
  recent: string[];
  /** Who runs the project: the standard crew, or a bot team picked in its own dialog. */
  crew?: CrewChoice;
  open?: ChipId;
  onOpen: (id: ChipId | undefined) => void;
  /** A folder here, or on a machine. */
  onFolder: (path: string, machine?: Machine) => void;
  onBrowse: () => void;
  onNoProject: () => void;
  onBranch: (plan: BranchPlan) => void;
  onSandbox: (mode: SandboxMode) => void;
  cloning?: string;
  cloneInto: string;
  /** Clones here into `cloneInto`, or on a machine into `into`. */
  onClone: (source: string, machine?: Machine, into?: string) => void;
  onCloneInto: () => void;
  machines: Machine[];
  onAddMachine: () => void;
}) {
  const close = () => onOpen(undefined);
  const toggle = (id: ChipId) => onOpen(open === id ? undefined : id);
  const andClose =
    <A extends unknown[]>(act: (...args: A) => void) =>
    (...args: A) => {
      act(...args);
      close();
    };
  const current = project.currentBranch ?? "HEAD";

  return (
    <div className="pickers" onKeyDown={(e) => e.key === "Escape" && open && (e.stopPropagation(), close())}>
      <Chip
        label={folderLabel(project, cloning)}
        icon={folderIcon(project, cloning)}
        mono={Boolean(project.root) && !project.noProject && !cloning}
        open={open === "folder" && !cloning}
        onToggle={() => !cloning && toggle("folder")}
        wide
      >
        <FolderMenu
          project={project}
          recent={recent}
          cloneInto={cloneInto}
          machines={machines}
          onFolder={andClose(onFolder)}
          onBrowse={andClose(onBrowse)}
          onClone={andClose(onClone)}
          onCloneInto={onCloneInto}
          onAddMachine={andClose(onAddMachine)}
          onNoProject={andClose(onNoProject)}
        />
      </Chip>
      {project.isRepo && !project.noProject && (
        <Chip label={branchLabel(project.branch, current)} icon={ICON.branch} mono open={open === "branch"} onToggle={() => toggle("branch")}>
          <BranchMenu project={project} current={current} onBranch={onBranch} />
        </Chip>
      )}
      <Chip label={SANDBOX_MODES.find((m) => m.id === (project.sandbox ?? "off"))?.short ?? "No sandbox"} icon={ICON.shield} open={open === "sandbox"} onToggle={() => toggle("sandbox")}>
        <SandboxMenu mode={project.sandbox ?? "off"} provider={project.provider} remote={Boolean(project.machine)} onPick={andClose(onSandbox)} />
      </Chip>
      {crew && (
        <>
          <span className="grow" />
          <Chip label={crew.label} icon={ICON.floor} open={open === "crew"} onToggle={() => toggle("crew")} right>
            <CrewMenu crew={crew} onDone={close} />
          </Chip>
        </>
      )}
    </div>
  );
}

function Chip({
  label,
  icon,
  open,
  onToggle,
  children,
  right,
  mono,
  wide,
}: {
  label: ReactNode;
  icon: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
  right?: boolean;
  mono?: boolean;
  wide?: boolean;
}) {
  return (
    <div className="chip-wrap" data-menu>
      <button type="button" className={`chip${mono ? " mono" : ""}${open ? " open" : ""}`} aria-expanded={open} onClick={onToggle}>
        <Stroke d={icon} size={14} />
        <span className="ellipsis">{label}</span>
        <span className="chev-down">
          <Stroke d={ICON.down} size={9} width={3} />
        </span>
      </button>
      {open && <div className={`pop-menu chip-menu pi${right ? " right" : ""}${wide ? " wide" : ""}`}>{children}</div>}
    </div>
  );
}

/** Stay on the current branch, start a new one, or check out another; each optionally in its own worktree. */
function BranchMenu({ project, current, onBranch }: { project: Project; current: string; onBranch: (plan: BranchPlan) => void }) {
  const plan = project.branch;
  const other = project.branches.find((b) => b !== current) ?? current;
  const existing = plan.mode === "existing" ? plan.branch : other;
  return (
    <>
      <div className="opt-list" role="radiogroup" aria-label="Branch">
        {/* Every option's controls are always there, so picking one never moves the others. */}
        <OptRow on={plan.mode === "stay"} title={`Stay on ${current}`} onPick={() => onBranch({ ...plan, mode: "stay", branch: "", worktree: false })} />
        <OptRow on={plan.mode === "new"} title="New branch" keep onPick={() => plan.mode !== "new" && onBranch({ ...plan, mode: "new", branch: NEW_BRANCH })}>
          <input
            className="mono field"
            aria-label="New branch name"
            placeholder={NEW_BRANCH}
            value={plan.mode === "new" ? plan.branch : ""}
            onChange={(e) => onBranch({ ...plan, mode: "new", branch: e.target.value })}
          />
        </OptRow>
        <OptRow on={plan.mode === "existing"} title="Existing branch" keep onPick={() => plan.mode !== "existing" && onBranch({ ...plan, mode: "existing", branch: other })}>
          <div className="col gap2 branch-list scrolly">
            {project.branches.map((b) => (
              <button
                key={b}
                type="button"
                className={`menu-item mono small${plan.mode === "existing" && plan.branch === b ? " on" : ""}`}
                onClick={() => onBranch({ ...plan, mode: "existing", branch: b })}
              >
                {b}
              </button>
            ))}
          </div>
          <span className="opt-inline-switch">
            <span className="grow">Pull the latest first</span>
            <Switch on={plan.pull} label="Pull the latest first" onChange={() => onBranch({ ...plan, mode: "existing", branch: existing, pull: !plan.pull })} />
          </span>
        </OptRow>
      </div>
      <div className={`opt-switch${inWorktree(plan) ? " on" : ""}`}>
        <span className="col gap2 grow minw0">
          <span className="strong">Separate worktree</span>
          {/* A worktree needs its own branch: switching it on from "Stay" starts a new one. */}
          <span className="mono dim2 tiny ellipsis" title={worktreePreview(project.root, plan.branch || NEW_BRANCH)}>
            {worktreePreview(project.root, plan.mode === "stay" ? NEW_BRANCH : plan.branch || "branch")}
          </span>
        </span>
        <Switch
          on={inWorktree(plan)}
          label="Separate worktree"
          onChange={() => onBranch(plan.mode === "stay" ? { ...plan, mode: "new", branch: NEW_BRANCH, worktree: true } : { ...plan, worktree: !plan.worktree })}
        />
      </div>
    </>
  );
}
