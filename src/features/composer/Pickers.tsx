import type { ReactNode } from "react";
import { homePath } from "../../shared/format";
import type { BranchPlan, Machine, Project, SandboxMode } from "../../shared/types";
import { SANDBOX_MODES } from "../sandbox/sandbox";
import { SandboxMenu } from "../sandbox/SandboxMenu";
import { ICON, Stroke } from "../../shared/ui/Icons";
import { BranchMenu, inWorktree } from "./BranchMenu";
import { CrewMenu, type CrewChoice } from "./CrewMenu";
import { FolderMenu } from "./FolderMenu";

type ChipId = "folder" | "branch" | "sandbox" | "crew";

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

