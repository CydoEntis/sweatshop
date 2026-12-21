import { useCallback, useEffect, useState } from "react";
import { errorText, githubAccount, type GithubAccount as Found } from "../../shared/api";
import { reportError } from "../../shared/problems";
import { ErrorNote } from "../../shared/ui/ErrorNote";
import { Skeleton } from "../../shared/ui/Skeleton";
import { TrackerLogo } from "../../shared/ui/TrackerLogo";
import { AccountPill } from "../models/AccountBits";

const SIGNED_OUT = /auth login|not logged|authentication/i;

/** GitHub through the person's own `gh`: Sweatshop keeps no GitHub key. */
export function GithubAccount({ onCopied }: { onCopied?: (what: string) => void }) {
  const [found, setFound] = useState<Found>();
  const [problem, setProblem] = useState<string>();
  const check = useCallback(() => {
    setFound(undefined);
    setProblem(undefined);
    githubAccount().then(setFound, (e: unknown) => setProblem(errorText(e)));
  }, []);
  useEffect(check, [check]);
  const copy = (text: string) =>
    navigator.clipboard.writeText(text).then(
      () => onCopied?.("Copied"),
      (e: unknown) => reportError("Couldn't copy", e),
    );
  const signedOut = found?.installed && !found.login && SIGNED_OUT.test(found.problem ?? "");
  return (
    <div className="account">
      <div className="row gap10">
        <TrackerLogo source="github" size={16} />
        <span className="strong grow">GitHub</span>
        <AccountPill state={found?.login ? "in" : found ? (found.installed ? "out" : "missing") : "checking"} />
        <button type="button" className="btn-quiet small-btn" disabled={!found && !problem} onClick={check}>
          Check again
        </button>
      </div>
      {!found && !problem && <Skeleton rows={1} widths={["40%"]} label="Checking GitHub" />}
      {found?.login && <span className="small">{found.login}, through the GitHub CLI. Sweatshop keeps no GitHub key.</span>}
      {found && !found.installed && <span className="small dim">Pull requests and issues come through the GitHub CLI. Install it from cli.github.com, then sign in.</span>}
      {signedOut && (
        <span className="small dim row gap6">
          Run
          <button type="button" className="btn-light small-btn mono" title="Copy" onClick={() => void copy("gh auth login")}>
            gh auth login
          </button>
          in a terminal, then check again.
        </span>
      )}
      {found?.installed && !found.login && !signedOut && found.problem && <ErrorNote className="small" lead="Couldn't ask the GitHub CLI who's signed in" text={found.problem} />}
      {problem && <ErrorNote className="small" text={problem} />}
    </div>
  );
}
