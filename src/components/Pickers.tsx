import { useEffect, useState, type ReactNode } from "react";
import { codexModels, errorText, type CodexModel } from "../lib/api";
import { homePath, worktreePreview } from "../lib/format";
import type { BranchPlan, Effort, Project, Provider } from "../lib/types";
import { Flames, Hat, ICON, PROVIDERS, Stroke } from "./Icons";

export const EFFORTS: { id: Effort; name: string; desc: string }[] = [
  { id: "low", name: "Low", desc: "Quick, light thinking" },
  { id: "medium", name: "Medium", desc: "The usual" },
  { id: "high", name: "High", desc: "Thinks it through" },
  { id: "max", name: "Max", desc: "Thinks as hard as it can" },
];

export const CLAUDE_MODELS = [
  { id: "", name: "Default", desc: "Whatever Claude Code picks" },
  { id: "opus", name: "Opus", desc: "Smartest, slowest, priciest" },
  { id: "sonnet", name: "Sonnet", desc: "The everyday workhorse" },
  { id: "haiku", name: "Haiku", desc: "Fast and cheap" },
];

export function modelName(project: Project): string {
  if (!project.model) return "Default";
  if (project.provider === "claude") return CLAUDE_MODELS.find((m) => m.id === project.model)?.name ?? project.model;
  return project.model;
}

export function modelLabel(project: Project): string {
  const effort = EFFORTS.find((e) => e.id === project.effort)?.name;
  return effort ? `${modelName(project)} · ${effort}` : modelName(project);
}

let codexCache: Promise<CodexModel[]> | undefined;

/** The agent, model and reasoning menu, opening upward from the message box. The agent can change only before the first order. */
export function ModelMenu({ project, onPatch, onProvider }: { project: Project; onPatch: (patch: Partial<Project>) => void; onProvider?: (provider: Provider) => void }) {
  const [codex, setCodex] = useState<CodexModel[]>();
  const [problem, setProblem] = useState<string>();
  useEffect(() => {
    if (project.provider !== "codex") return;
    codexCache ??= codexModels();
    codexCache.then(setCodex, (e: unknown) => {
      codexCache = undefined;
      setProblem(errorText(e));
    });
  }, [project.provider]);

  const models =
    project.provider === "claude"
      ? CLAUDE_MODELS
      : [{ id: "", name: "Default", desc: "Whatever Codex picks" }, ...(codex ?? []).map((m) => ({ id: m.id, name: m.name, desc: m.isDefault ? "Codex's default" : "" }))];

  return (
    <div className="pop-menu model-menu pi" role="dialog" aria-label="Agent, model and reasoning" data-menu>
      {onProvider && (
        <>
          <span className="menu-label">Foreman</span>
          <div className="agent-grid">
            {(["claude", "codex"] as const).map((p) => (
              <button key={p} type="button" className={`agent${project.provider === p ? " on" : ""}`} aria-pressed={project.provider === p} onClick={() => onProvider(p)}>
                <Hat provider={p} size={22} eyes={false} />
                <span className="col">
                  <span className="strong">{PROVIDERS[p].label}</span>
                  <span className="tiny dim">{AGENT_LOGIN[p]}</span>
                </span>
              </button>
            ))}
          </div>
        </>
      )}
      <span className="menu-label">Model</span>
      <div className="col">
        {models.map((m) => (
          <button key={m.id || "default"} type="button" className={`menu-item${project.model === m.id ? " on" : ""}`} aria-pressed={project.model === m.id} onClick={() => onPatch({ model: m.id })}>
            <span className="strong w86">{m.name}</span>
            <span className="dim small">{m.desc}</span>
          </button>
        ))}
        {project.provider === "codex" && !codex && !problem && <span className="dim small pad">Asking Codex for its models…</span>}
        {problem && <span className="err small pad">{problem}</span>}
      </div>
      <span className="menu-label">Reasoning</span>
      <div className="effort-grid">
        {EFFORTS.map((e, i) => {
          const on = project.effort === e.id;
          return (
            <button key={e.id} type="button" className={`effort${on ? " on" : ""}`} aria-pressed={on} title={e.desc} onClick={() => onPatch({ effort: on ? undefined : e.id })}>
              <Flames count={i + 1} color={on ? "#0A0908" : "#FF9F1C"} />
              <span>{e.name}</span>
            </button>
          );
        })}
      </div>
      <span className="mono dim small pad">{project.effort ? "Click again for the agent's default" : "Using the agent's default effort"} · applies to your next order</span>
    </div>
  );
}

type ChipId = "folder" | "branch";

/** Which account each agent bills, so "ChatGPT" is findable even though the program is Codex. */
const AGENT_LOGIN: Record<Provider, string> = { claude: "Claude login", codex: "ChatGPT login" };

function Chip({
  label,
  icon,
  open,
  onToggle,
  children,
  right,
  mono,
  color,
}: {
  label: ReactNode;
  icon: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
  right?: boolean;
  mono?: boolean;
  color?: string;
}) {
  return (
    <div className="chip-wrap" data-menu>
      <button type="button" className={`chip${mono ? " mono" : ""}${open ? " open" : ""}`} style={{ color }} aria-expanded={open} onClick={onToggle}>
        <Stroke d={icon} size={14} />
        <span className="ellipsis">{label}</span>
        <span className="chev-down">
          <Stroke d={ICON.down} size={9} width={3} />
        </span>
      </button>
      {open && <div className={`pop-menu chip-menu pi${right ? " right" : ""}`}>{children}</div>}
    </div>
  );
}

/** Folder, foreman and branch pickers above the message box of a project nobody started yet. */
export function Pickers({
  project,
  recent,
  open,
  onOpen,
  onFolder,
  onBrowse,
  onNoProject,
  onBranch,
}: {
  project: Project;
  recent: string[];
  open?: ChipId;
  onOpen: (id: ChipId | undefined) => void;
  onFolder: (path: string) => void;
  onBrowse: () => void;
  onNoProject: () => void;
  onBranch: (plan: BranchPlan) => void;
}) {
  const setOpen = onOpen;
  const [typed, setTyped] = useState(project.root);
  useEffect(() => setTyped(project.root), [project.root]);
  const toggle = (id: ChipId) => setOpen(open === id ? undefined : id);
  const plan = project.branch;
  const current = project.currentBranch ?? "HEAD";

  const folderLabel = project.noProject ? "No project" : project.root ? homePath(project.root) : "Pick a folder";
  const branchName = plan.mode === "stay" ? current : plan.mode === "new" ? `new branch ${plan.branch || "…"}` : plan.branch || "pick a branch";
  const branchLabel = plan.worktree && plan.mode !== "stay" ? `${branchName} · worktree` : branchName;

  return (
    <div className="pickers" onKeyDown={(e) => e.key === "Escape" && open && (e.stopPropagation(), setOpen(undefined))}>
      <Chip label={folderLabel} icon={project.noProject ? ICON.lines : ICON.folder} mono={Boolean(project.root) && !project.noProject} open={open === "folder"} onToggle={() => toggle("folder")}>
        <button type="button" className={`menu-item stack${project.noProject ? " on" : ""}`} onClick={() => (onNoProject(), setOpen(undefined))}>
          <span className="strong">No project</span>
          <span className="dim small">Just chat. No folder, no branch.</span>
        </button>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (typed.trim()) onFolder(typed.trim());
            setOpen(undefined);
          }}
        >
          <input className="mono field" aria-label="Folder path" placeholder="Paste a folder path, then Enter" value={typed} onChange={(e) => setTyped(e.target.value)} />
        </form>
        {recent.length > 0 && <span className="menu-label">Recent</span>}
        {recent.map((f) => (
          <button key={f} type="button" className="menu-item mono small" onClick={() => (onFolder(f), setOpen(undefined))}>
            {f}
          </button>
        ))}
        <button type="button" className="menu-item strong browse" onClick={() => (onBrowse(), setOpen(undefined))}>
          Browse…
        </button>
      </Chip>
      {project.isRepo && !project.noProject && (
        <Chip label={branchLabel} icon={ICON.branch} mono open={open === "branch"} onToggle={() => toggle("branch")} right>
          <div className="seg">
            {(
              [
                ["stay", "As it is"],
                ["new", "New branch"],
                ["existing", "Existing"],
              ] as const
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                className={plan.mode === mode ? "on" : ""}
                aria-pressed={plan.mode === mode}
                onClick={() =>
                  onBranch({
                    ...plan,
                    mode,
                    branch: mode === "new" ? plan.branch || "sweat/new-work" : mode === "existing" ? project.branches.find((b) => b !== current) ?? current : "",
                    worktree: mode === "stay" ? false : plan.worktree,
                  })
                }
              >
                {label}
              </button>
            ))}
          </div>
          {plan.mode === "stay" && <span className="dim small pad">The foreman works on {current} in the folder, as it is now.</span>}
          {plan.mode === "new" && (
            <div className="col gap4">
              <input className="mono field" aria-label="New branch name" value={plan.branch} onChange={(e) => onBranch({ ...plan, branch: e.target.value })} />
              <span className="dim small">Branches off {current}</span>
            </div>
          )}
          {plan.mode === "existing" && (
            <div className="col gap2 branch-list scrolly">
              {project.branches.map((b) => (
                <button key={b} type="button" className={`menu-item mono small${plan.branch === b ? " on" : ""}`} onClick={() => onBranch({ ...plan, branch: b })}>
                  {b}
                </button>
              ))}
              <label className="check">
                <input type="checkbox" checked={plan.pull} onChange={() => onBranch({ ...plan, pull: !plan.pull })} />
                Pull latest before starting
              </label>
            </div>
          )}
          {plan.mode !== "stay" && (
            <label className="check boxed">
              <input type="checkbox" checked={plan.worktree} onChange={() => onBranch({ ...plan, worktree: !plan.worktree })} />
              <span className="col gap2">
                <span className="strong">Work in a separate worktree</span>
                <span className="mono dim small">{worktreePreview(project.root, plan.branch || "branch")}</span>
              </span>
            </label>
          )}
        </Chip>
      )}
    </div>
  );
}
