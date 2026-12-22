import { useEffect, useState } from "react";
import { IconButton } from "../../shared/ui/IconButton";
import { errorText, githubRepos, type GhRepos } from "../../shared/api";
import { ICON, Stroke } from "../../shared/ui/Icons";
import { Skeleton } from "../../shared/ui/Skeleton";
import { pushedAgo } from "./folders";
import { ErrorNote } from "../../shared/ui/ErrorNote";

let ghCache: Promise<GhRepos> | undefined;

/** The boss's GitHub repos, asked for once and shared by every menu; a failed or signed-out answer is asked again. */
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
export function GithubList({ query, into, onClone, onChangeInto }: { query: string; into: string; onClone: (repo: string) => void; onChangeInto?: () => void }) {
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
      {!gh && !problem && <Skeleton rows={3} icon label="Asking GitHub for your repos" />}
      {problem && <ErrorNote className="small pad" text={problem} />}
      {gh?.state === "missing" && (
        <span className="dim small pad">
          Install the GitHub CLI (<span className="mono">gh</span>) and run <span className="mono">gh auth login</span> to see your repos here. Pasting a link above still works.{" "}
          <IconButton icon="retry" label="Check again" onClick={retry} />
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
