import { useEffect, useState, type ReactNode } from "react";
import { errorText, remoteDirs, remoteOf, type RemoteDir } from "../../shared/api";
import { homePath } from "../../shared/format";
import { loadRecentOn } from "../../shared/storage";
import type { Machine, Project } from "../../shared/types";
import { ICON, Stroke } from "../../shared/ui/Icons";
import { Skeleton } from "../../shared/ui/Skeleton";
import { farJoin, farParent, farPath, farShown, isPathText, isRepoText, matching, recentMatching } from "./folders";
import { GithubList } from "./GithubList";
import { useLatest } from "../../shared/useLatest";
import { ErrorNote } from "../../shared/ui/ErrorNote";

const HERE = "here";

/** Where the foreman works: a folder on this computer or another machine, a GitHub repo cloned in, or no folder at all. */
export function FolderMenu({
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
  const [on, setOn] = useState<string>(project.machine && machines.some((m) => m.id === project.machine?.id) ? project.machine.id : HERE);
  const machine = machines.find((m) => m.id === on);

  return (
    <div className="pick">
      <div className="pick-where" role="tablist" aria-label="Which computer">
        <WhereTab on={!machine} icon={ICON.folder} onClick={() => setOn(HERE)}>
          This computer
        </WhereTab>
        {machines.map((m) => (
          <WhereTab key={m.id} on={machine?.id === m.id} icon={ICON.server} title={m.host} onClick={() => setOn(m.id)}>
            <span className="ellipsis">{m.name}</span>
          </WhereTab>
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

function WhereTab({ on, icon, title, onClick, children }: { on: boolean; icon: string; title?: string; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" role="tab" aria-selected={on} className={on ? "on" : ""} title={title} onClick={onClick}>
      <Stroke d={icon} size={12} />
      {children}
    </button>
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
  const isPath = isPathText(text);
  const isRepo = !isPath && isRepoText(text);
  const folders = recentMatching(recent, q);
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
      <PickSearch label="Search folders and GitHub, or paste a path or link" placeholder="Search, or paste a folder path or git link" value={query} onChange={setQuery} onEnter={first} />
      {isPath && (
        <PickGo icon={ICON.folder} onClick={() => onFolder(text)}>
          Open <span className="mono">{text}</span>
        </PickGo>
      )}
      {isRepo && (
        <PickGo icon={ICON.download} onClick={() => onClone(text)}>
          Clone <span className="mono">{text}</span> into <span className="mono">{into}</span>
        </PickGo>
      )}
      <div className="pick-list scrolly">
        <span className="menu-label">Recent</span>
        {folders.map((f) => (
          <FolderRow key={f} on={local && project.root === f} name={homePath(f)} onClick={() => onFolder(f)} />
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

/** A folder listing on another machine, walked over ssh one folder at a time. */
function useFarFolders(machine: Machine, start: string | undefined, onLoaded: () => void) {
  const [dir, setDir] = useState<RemoteDir>();
  const [loading, setLoading] = useState(true);
  const [problem, setProblem] = useState<string>();
  const loaded = useLatest(onLoaded);

  const go = (path?: string) => {
    setLoading(true);
    setProblem(undefined);
    remoteDirs(remoteOf(machine)!, path).then(
      (d) => {
        setDir(d);
        loaded.current();
        setLoading(false);
      },
      (e: unknown) => {
        setProblem(errorText(e));
        setLoading(false);
      },
    );
  };

  useEffect(() => {
    go(start);
    // Only when the menu opens on this machine; walking around is up to the boss after that.
  }, [machine.id]);

  return { dir, loading, problem, go };
}

/** Folders on another machine, walked over ssh: recent ones, then the folder being looked at. */
function RemoteFolders({ machine, project, onFolder, onClone }: { machine: Machine; project: Project; onFolder: (path: string) => void; onClone: (source: string, into: string) => void }) {
  const [query, setQuery] = useState("");
  const onThisMachine = project.machine?.id === machine.id;
  const { dir, loading, problem, go } = useFarFolders(machine, onThisMachine && project.root ? farParent(project.root) : undefined, () => setQuery(""));
  const recent = loadRecentOn(machine.id);

  const text = query.trim();
  const q = text.toLowerCase();
  const home = dir?.home ?? "";
  const asPath = farPath(text, home);
  const isRepo = !asPath && isRepoText(text);
  const folders = recentMatching(recent, q);
  const inside = matching(dir?.dirs ?? [], q);
  const into = dir ? farShown(dir.path, home) : "…";

  const first = () => {
    if (asPath) go(asPath);
    else if (isRepo && dir) onClone(text, dir.path);
    else if (inside[0] && dir) go(farJoin(dir.path, inside[0]));
  };

  return (
    <>
      <PickSearch label={`Search folders on ${machine.name}, or paste a path or git link`} placeholder={`Filter, or paste a path or git link on ${machine.name}`} value={query} onChange={setQuery} onEnter={first} />
      {asPath && (
        <PickGo icon={ICON.folder} onClick={() => go(asPath)}>
          Go to <span className="mono">{asPath}</span>
        </PickGo>
      )}
      {isRepo && dir && (
        <PickGo icon={ICON.download} onClick={() => onClone(text, dir.path)}>
          Clone <span className="mono">{text}</span> into <span className="mono">{into}</span> on {machine.name}
        </PickGo>
      )}
      <div className="pick-list scrolly">
        {folders.length > 0 && <span className="menu-label">Recent on {machine.name}</span>}
        {folders.map((f) => (
          <FolderRow key={f} on={onThisMachine && project.root === f} name={farShown(f, home)} onClick={() => onFolder(f)} />
        ))}
        <span className="menu-label row">
          <span className="ellipsis">Folders on {machine.name}</span>
          <span className="grow" />
          {loading && <span className="tiny dim">connecting…</span>}
        </span>
        {problem && (
          <span className="small pad col gap4">
            <ErrorNote text={problem} />
            <button type="button" className="link-btn" onClick={() => go(dir?.path)}>
              Try again
            </button>
          </span>
        )}
        {dir && <FarHere dir={dir} shown={into} loading={loading} onUp={() => go(farParent(dir.path))} onUse={() => onFolder(dir.path)} />}
        {inside.map((d) => (
          <FolderRow key={d} on={false} name={d} disabled={loading} onClick={() => dir && go(farJoin(dir.path, d))} />
        ))}
        {loading && !inside.length && <Skeleton rows={4} icon label={`Reading folders on ${machine.name}`} />}
        {dir && !loading && inside.length === 0 && <span className="dim small pad">{q ? "No folder here matches." : "No folders in here."}</span>}
        {dir && <GithubList query={q} into={`${into} on ${machine.name}`} onClone={(repo) => onClone(repo, dir.path)} />}
      </div>
    </>
  );
}

/** The folder being looked at on another machine: up a level, or work in it. */
function FarHere({ dir, shown, loading, onUp, onUse }: { dir: RemoteDir; shown: string; loading: boolean; onUp: () => void; onUse: () => void }) {
  return (
    <div className="far-here">
      <button type="button" className="far-up" aria-label="Up a folder" title="Up a folder" disabled={dir.path === "/" || loading} onClick={onUp}>
        ↑
      </button>
      <span className="mono small ellipsis grow" title={dir.path}>
        {shown}
      </span>
      {dir.isRepo && <span className="tag">git</span>}
      <button type="button" className="btn-light small-btn" disabled={loading} onClick={onUse}>
        Use this folder
      </button>
    </div>
  );
}

function PickSearch({ label, placeholder, value, onChange, onEnter }: { label: string; placeholder: string; value: string; onChange: (value: string) => void; onEnter: () => void }) {
  return (
    <div className="pick-search">
      <Stroke d={ICON.search} size={14} />
      <input
        autoFocus
        aria-label={label}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== "Enter") return;
          e.preventDefault();
          onEnter();
        }}
      />
    </div>
  );
}

/** What the typed text would do: open that path, or clone that repo. */
function PickGo({ icon, onClick, children }: { icon: string; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className="menu-item pick-go" onClick={onClick}>
      <Stroke d={icon} size={14} />
      <span className="ellipsis">{children}</span>
    </button>
  );
}

function FolderRow({ on, name, disabled, onClick }: { on: boolean; name: string; disabled?: boolean; onClick: () => void }) {
  return (
    <button type="button" className={`menu-item pick-row${on ? " on" : ""}`} disabled={disabled} onClick={onClick}>
      <Stroke d={ICON.folder} size={14} />
      <span className="mono small ellipsis">{name}</span>
    </button>
  );
}
