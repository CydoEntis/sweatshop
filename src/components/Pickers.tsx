import { useEffect, useState, type ReactNode } from "react";
import { codexModels, errorText, githubRepos, remoteDirs, remoteOf, type CodexModel, type GhRepos, type RemoteDir } from "../lib/api";
import { homePath, worktreePreview } from "../lib/format";
import { loadRecentOn } from "../lib/storage";
import type { BranchPlan, Effort, Machine, Project, Provider } from "../lib/types";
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
        <div className="agent-seg" role="group" aria-label="Foreman">
          {(["claude", "codex"] as const).map((p) => (
            <button key={p} type="button" className={project.provider === p ? "on" : ""} aria-pressed={project.provider === p} title={`${PROVIDERS[p].detail}, uses your ${AGENT_LOGIN[p]}`} onClick={() => onProvider(p)}>
              <Hat provider={p} size={16} eyes={false} />
              <span className="strong">{PROVIDERS[p].label}</span>
              <span className="tiny dim">{AGENT_LOGIN[p]}</span>
            </button>
          ))}
        </div>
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
      <span className="menu-label row">
        Reasoning
        <span className="grow" />
        <span className="tiny dim">{project.effort ? "click again for default" : "agent's default"}</span>
      </span>
      <div className="effort-grid">
        {EFFORTS.map((e, i) => {
          const on = project.effort === e.id;
          return (
            <button key={e.id} type="button" className={`effort${on ? " on" : ""}`} aria-pressed={on} title={`${e.desc} · applies to your next order`} onClick={() => onPatch({ effort: on ? undefined : e.id })}>
              <Flames count={i + 1} color={on ? "#0A0908" : "#FF9F1C"} />
              <span>{e.name}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

type ChipId = "folder" | "branch";

/** Which account each agent bills, so "ChatGPT" is findable even though the program is Codex. */
const AGENT_LOGIN: Record<Provider, string> = { claude: "Claude", codex: "ChatGPT" };

function Chip({
  label,
  icon,
  open,
  onToggle,
  children,
  right,
  mono,
  color,
  wide,
}: {
  label: ReactNode;
  icon: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
  right?: boolean;
  mono?: boolean;
  color?: string;
  wide?: boolean;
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
      {open && <div className={`pop-menu chip-menu pi${right ? " right" : ""}${wide ? " wide" : ""}`}>{children}</div>}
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
  cloning,
  cloneInto,
  onClone,
  onCloneInto,
  machines,
  onAddMachine,
}: {
  project: Project;
  recent: string[];
  open?: ChipId;
  onOpen: (id: ChipId | undefined) => void;
  /** A folder here, or on a machine. */
  onFolder: (path: string, machine?: Machine) => void;
  onBrowse: () => void;
  onNoProject: () => void;
  onBranch: (plan: BranchPlan) => void;
  cloning?: string;
  cloneInto: string;
  /** Clones here into `cloneInto`, or on a machine into `into`. */
  onClone: (source: string, machine?: Machine, into?: string) => void;
  onCloneInto: () => void;
  machines: Machine[];
  onAddMachine: () => void;
}) {
  const setOpen = onOpen;
  const toggle = (id: ChipId) => setOpen(open === id ? undefined : id);
  const plan = project.branch;
  const current = project.currentBranch ?? "HEAD";

  const place = project.machine ? `${project.machine.name}: ${project.root}` : homePath(project.root);
  const folderLabel = cloning ? `Cloning ${cloning}…` : project.noProject ? "No project" : project.root ? place : "Pick a project";
  const branchName = plan.mode === "stay" ? current : plan.mode === "new" ? `new branch ${plan.branch || "…"}` : plan.branch || "pick a branch";
  const branchLabel = plan.worktree && plan.mode !== "stay" ? `${branchName} · worktree` : branchName;

  return (
    <div className="pickers" onKeyDown={(e) => e.key === "Escape" && open && (e.stopPropagation(), setOpen(undefined))}>
      <Chip
        label={folderLabel}
        icon={cloning ? ICON.download : project.noProject ? ICON.lines : project.machine ? ICON.server : ICON.folder}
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
          onFolder={(path, machine) => (onFolder(path, machine), setOpen(undefined))}
          onBrowse={() => (onBrowse(), setOpen(undefined))}
          onClone={(source, machine, into) => (onClone(source, machine, into), setOpen(undefined))}
          onCloneInto={onCloneInto}
          onAddMachine={() => (onAddMachine(), setOpen(undefined))}
          onNoProject={() => (onNoProject(), setOpen(undefined))}
        />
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

/** An address git can clone: owner/name on GitHub, or an https, ssh or git@ link. The backend checks it again. */
const REPO_TEXT = /^(https:\/\/|ssh:\/\/|git@)\S+$|^[\w.-]+\/[\w.-]+$/i;
/** A folder path on Windows, macOS or Linux. */
const PATH_TEXT = /^([A-Za-z]:[\\/]|\/|~[\\/]?|\\\\)/;
const RECENT_SHOWN = 6;
const DAY_MS = 86_400_000;

let ghCache: Promise<GhRepos> | undefined;

function pushedAgo(iso: string | null): string {
  if (!iso) return "";
  const days = Math.floor((Date.now() - Date.parse(iso)) / DAY_MS);
  if (Number.isNaN(days)) return "";
  if (days < 1) return "today";
  if (days < 30) return `${days}d ago`;
  if (days < 365) return `${Math.floor(days / 30)}mo ago`;
  return `${Math.floor(days / 365)}y ago`;
}

/** The boss's GitHub repos, asked for once and shared by every menu. */
function useGithub() {
  const [gh, setGh] = useState<GhRepos>();
  const [problem, setProblem] = useState<string>();
  const [tries, setTries] = useState(0);
  useEffect(() => {
    ghCache ??= githubRepos();
    let live = true;
    ghCache.then(
      (result) => {
        if (result.state !== "ok") ghCache = undefined;
        if (live) setGh(result);
      },
      (e: unknown) => {
        ghCache = undefined;
        if (live) setProblem(errorText(e));
      },
    );
    return () => {
      live = false;
    };
  }, [tries]);
  return { gh, problem, retry: () => setTries((t) => t + 1) };
}

/** GitHub repos to clone, with what to do when gh is missing or signed out. */
function GithubList({ query, into, onClone, onChangeInto }: { query: string; into: string; onClone: (repo: string) => void; onChangeInto?: () => void }) {
  const { gh, problem, retry } = useGithub();
  const repos = gh?.state === "ok" ? gh.repos.filter((r) => !query || r.fullName.toLowerCase().includes(query) || r.description?.toLowerCase().includes(query)) : [];
  return (
    <>
      <span className="menu-label row">
        GitHub
        <span className="grow" />
        <span className="tiny dim ellipsis">
          clones into{" "}
          {onChangeInto ? (
            <button type="button" className="link-btn mono" title="Change where clones go" onClick={onChangeInto}>
              {into}
            </button>
          ) : (
            <span className="mono">{into}</span>
          )}
        </span>
      </span>
      {!gh && !problem && <span className="dim small pad">Asking GitHub for your repos…</span>}
      {problem && <span className="err small pad">{problem}</span>}
      {gh?.state === "missing" && (
        <span className="dim small pad">
          Install the GitHub CLI (<span className="mono">gh</span>) and run <span className="mono">gh auth login</span> to see your repos here. Pasting a link above still works.{" "}
          <button type="button" className="link-btn" onClick={retry}>
            Check again
          </button>
        </span>
      )}
      {gh?.state === "signedOut" && (
        <span className="dim small pad">
          GitHub said no: {gh.detail || "not signed in"}. Run <span className="mono">gh auth login</span>, then{" "}
          <button type="button" className="link-btn" onClick={retry}>
            check again
          </button>
          .
        </span>
      )}
      {gh?.state === "ok" && repos.length === 0 && <span className="dim small pad">{query ? "No repo matches." : "No repos on this GitHub account."}</span>}
      {repos.map((r) => (
        <button key={r.fullName} type="button" className="menu-item pick-repo" title={`Clone ${r.fullName} into ${into}`} onClick={() => onClone(r.fullName)}>
          <Stroke d={r.private ? ICON.lock : ICON.repo} size={14} />
          <span className="col minw0 grow">
            <span className="strong small ellipsis">{r.fullName}</span>
            {r.description && <span className="tiny dim ellipsis">{r.description}</span>}
          </span>
          <span className="tiny dim nowrap">{pushedAgo(r.pushedAt)}</span>
        </button>
      ))}
    </>
  );
}

/** Where the foreman works: a folder on this computer or another machine, a GitHub repo cloned in, or no folder at all. */
function FolderMenu({
  project,
  recent,
  cloneInto,
  machines,
  onFolder,
  onBrowse,
  onClone,
  onCloneInto,
  onAddMachine,
  onNoProject,
}: {
  project: Project;
  recent: string[];
  cloneInto: string;
  machines: Machine[];
  onFolder: (path: string, machine?: Machine) => void;
  onBrowse: () => void;
  onClone: (source: string, machine?: Machine, into?: string) => void;
  onCloneInto: () => void;
  onAddMachine: () => void;
  onNoProject: () => void;
}) {
  const [on, setOn] = useState<string>(project.machine && machines.some((m) => m.id === project.machine?.id) ? project.machine.id : "here");
  const machine = machines.find((m) => m.id === on);

  return (
    <div className="pick">
      <div className="pick-where" role="tablist" aria-label="Which computer">
        <button type="button" role="tab" aria-selected={!machine} className={!machine ? "on" : ""} onClick={() => setOn("here")}>
          <Stroke d={ICON.folder} size={12} />
          This computer
        </button>
        {machines.map((m) => (
          <button key={m.id} type="button" role="tab" aria-selected={machine?.id === m.id} className={machine?.id === m.id ? "on" : ""} title={m.host} onClick={() => setOn(m.id)}>
            <Stroke d={ICON.server} size={12} />
            <span className="ellipsis">{m.name}</span>
          </button>
        ))}
        <button type="button" className="pick-add" title="Add a machine you reach with ssh" onClick={onAddMachine}>
          {machines.length ? "+" : "+ Add a machine"}
        </button>
      </div>
      {machine ? (
        <RemoteFolders key={machine.id} machine={machine} project={project} onFolder={(path) => onFolder(path, machine)} onClone={(source, into) => onClone(source, machine, into)} />
      ) : (
        <LocalFolders project={project} recent={recent} cloneInto={cloneInto} onFolder={onFolder} onBrowse={onBrowse} onClone={onClone} onCloneInto={onCloneInto} />
      )}
      <button type="button" className={`menu-item pick-row pick-chat${project.noProject ? " on" : ""}`} onClick={onNoProject}>
        <Stroke d={ICON.lines} size={14} />
        <span className="strong">No project</span>
        <span className="dim small">just chat, no folder</span>
      </button>
    </div>
  );
}

function LocalFolders({
  project,
  recent,
  cloneInto,
  onFolder,
  onBrowse,
  onClone,
  onCloneInto,
}: {
  project: Project;
  recent: string[];
  cloneInto: string;
  onFolder: (path: string) => void;
  onBrowse: () => void;
  onClone: (source: string) => void;
  onCloneInto: () => void;
}) {
  const [query, setQuery] = useState("");
  const text = query.trim();
  const q = text.toLowerCase();
  const isPath = PATH_TEXT.test(text);
  const isRepo = !isPath && REPO_TEXT.test(text);
  const folders = recent.filter((f) => !q || f.toLowerCase().includes(q)).slice(0, RECENT_SHOWN);
  const into = cloneInto ? homePath(cloneInto) : "…";
  const local = !project.machine;

  const first = () => {
    if (!text) return;
    if (isPath) return onFolder(text);
    if (isRepo) return onClone(text);
    if (folders[0]) return onFolder(folders[0]);
  };

  return (
    <>
      <div className="pick-search">
        <Stroke d={ICON.search} size={14} />
        <input
          autoFocus
          aria-label="Search folders and GitHub, or paste a path or link"
          placeholder="Search, or paste a folder path or git link"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            first();
          }}
        />
      </div>
      {isPath && (
        <button type="button" className="menu-item pick-go" onClick={() => onFolder(text)}>
          <Stroke d={ICON.folder} size={14} />
          <span className="ellipsis">
            Open <span className="mono">{text}</span>
          </span>
        </button>
      )}
      {isRepo && (
        <button type="button" className="menu-item pick-go" onClick={() => onClone(text)}>
          <Stroke d={ICON.download} size={14} />
          <span className="ellipsis">
            Clone <span className="mono">{text}</span> into <span className="mono">{into}</span>
          </span>
        </button>
      )}
      <div className="pick-list scrolly">
        <span className="menu-label">Recent</span>
        {folders.map((f) => (
          <button key={f} type="button" className={`menu-item pick-row${local && project.root === f ? " on" : ""}`} onClick={() => onFolder(f)}>
            <Stroke d={ICON.folder} size={14} />
            <span className="mono small ellipsis">{homePath(f)}</span>
          </button>
        ))}
        {q && folders.length === 0 && <span className="dim small pad">No recent folder matches.</span>}
        <button type="button" className="menu-item pick-row strong" onClick={onBrowse}>
          <Stroke d={ICON.search} size={14} />
          Browse for a folder…
        </button>
        <GithubList query={q} into={into} onClone={onClone} onChangeInto={onCloneInto} />
      </div>
    </>
  );
}

/** The parent of a full path on another machine, which always uses `/`. */
const farParent = (path: string) => path.replace(/\/[^/]+\/?$/, "") || "/";
const farJoin = (dir: string, name: string) => `${dir.replace(/\/$/, "")}/${name}`;

/** Folders on another machine, walked over ssh: recent ones, then the folder being looked at. */
function RemoteFolders({ machine, project, onFolder, onClone }: { machine: Machine; project: Project; onFolder: (path: string) => void; onClone: (source: string, into: string) => void }) {
  const [query, setQuery] = useState("");
  const [dir, setDir] = useState<RemoteDir>();
  const [loading, setLoading] = useState(true);
  const [problem, setProblem] = useState<string>();
  const recent = loadRecentOn(machine.id);

  const go = (path?: string) => {
    setLoading(true);
    setProblem(undefined);
    remoteDirs(remoteOf(machine)!, path).then(
      (d) => {
        setDir(d);
        setQuery("");
        setLoading(false);
      },
      (e: unknown) => {
        setProblem(errorText(e));
        setLoading(false);
      },
    );
  };

  useEffect(() => {
    go(project.machine?.id === machine.id && project.root ? farParent(project.root) : undefined);
    // Only when the menu opens on this machine; walking around is up to the boss after that.
  }, [machine.id]);

  const text = query.trim();
  const q = text.toLowerCase();
  const home = dir?.home ?? "";
  const asPath = text.startsWith("/") ? text : text.startsWith("~/") && home ? farJoin(home, text.slice(2)) : text === "~" ? home : "";
  const isRepo = !asPath && REPO_TEXT.test(text);
  const folders = recent.filter((f) => !q || f.toLowerCase().includes(q)).slice(0, RECENT_SHOWN);
  const inside = (dir?.dirs ?? []).filter((d) => !q || d.toLowerCase().includes(q));
  const shown = (path: string) => (home && path.startsWith(`${home}/`) ? `~${path.slice(home.length)}` : path === home ? "~" : path);
  const into = dir ? shown(dir.path) : "…";

  return (
    <>
      <div className="pick-search">
        <Stroke d={ICON.search} size={14} />
        <input
          autoFocus
          aria-label={`Search folders on ${machine.name}, or paste a path or git link`}
          placeholder={`Filter, or paste a path or git link on ${machine.name}`}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            if (asPath) go(asPath);
            else if (isRepo && dir) onClone(text, dir.path);
            else if (inside[0] && dir) go(farJoin(dir.path, inside[0]));
          }}
        />
      </div>
      {asPath && (
        <button type="button" className="menu-item pick-go" onClick={() => go(asPath)}>
          <Stroke d={ICON.folder} size={14} />
          <span className="ellipsis">
            Go to <span className="mono">{asPath}</span>
          </span>
        </button>
      )}
      {isRepo && dir && (
        <button type="button" className="menu-item pick-go" onClick={() => onClone(text, dir.path)}>
          <Stroke d={ICON.download} size={14} />
          <span className="ellipsis">
            Clone <span className="mono">{text}</span> into <span className="mono">{into}</span> on {machine.name}
          </span>
        </button>
      )}
      <div className="pick-list scrolly">
        {folders.length > 0 && <span className="menu-label">Recent on {machine.name}</span>}
        {folders.map((f) => (
          <button key={f} type="button" className={`menu-item pick-row${project.machine?.id === machine.id && project.root === f ? " on" : ""}`} onClick={() => onFolder(f)}>
            <Stroke d={ICON.folder} size={14} />
            <span className="mono small ellipsis">{shown(f)}</span>
          </button>
        ))}
        <span className="menu-label row">
          <span className="ellipsis">Folders on {machine.name}</span>
          <span className="grow" />
          {loading && <span className="tiny dim">connecting…</span>}
        </span>
        {problem && (
          <span className="err small pad">
            {problem}{" "}
            <button type="button" className="link-btn" onClick={() => go(dir?.path)}>
              Try again
            </button>
          </span>
        )}
        {dir && (
          <div className="far-here">
            <button type="button" className="far-up" aria-label="Up a folder" title="Up a folder" disabled={dir.path === "/" || loading} onClick={() => go(farParent(dir.path))}>
              ↑
            </button>
            <span className="mono small ellipsis grow" title={dir.path}>
              {shown(dir.path)}
            </span>
            {dir.isRepo && <span className="tag">git</span>}
            <button type="button" className="btn-light small-btn" disabled={loading} onClick={() => onFolder(dir.path)}>
              Use this folder
            </button>
          </div>
        )}
        {inside.map((d) => (
          <button key={d} type="button" className="menu-item pick-row" disabled={loading} onClick={() => dir && go(farJoin(dir.path, d))}>
            <Stroke d={ICON.folder} size={14} />
            <span className="mono small ellipsis">{d}</span>
          </button>
        ))}
        {dir && !loading && inside.length === 0 && <span className="dim small pad">{q ? "No folder here matches." : "No folders in here."}</span>}
        {dir && <GithubList query={q} into={`${into} on ${machine.name}`} onClone={(repo) => onClone(repo, dir.path)} />}
      </div>
    </>
  );
}
