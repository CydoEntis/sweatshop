/** What went wrong listing a folder's pull requests, so the page can say what to do. */
export type PullProblem = "notGithub" | "noRemote" | "notFound" | "signedOut" | "noGh" | "rateLimit" | "offline" | "other";

export function pullProblem(error: string): PullProblem {
  const e = error.toLowerCase();
  if (e.includes("isn't on github")) return "notGithub";
  if (e.includes("no origin remote")) return "noRemote";
  if (e.includes("gh isn't installed")) return "noGh";
  if (e.includes("gh auth login") || e.includes("not logged") || e.includes("authentication") || e.includes("bad credentials")) return "signedOut";
  if (e.includes("could not resolve to a") || e.includes("not found") || e.includes("http 404")) return "notFound";
  if (e.includes("rate limit")) return "rateLimit";
  if (e.includes("could not resolve host") || e.includes("connect") || e.includes("timed out") || e.includes("network") || e.includes("dial tcp")) return "offline";
  return "other";
}

/** `owner/name` out of gh's own words, or undefined when it didn't say. */
export function repoIn(error: string): string | undefined {
  return /with the name '([^']+)'/.exec(error)?.[1] ?? /-R (\S+)/.exec(error)?.[1];
}

export type PullFailure = { key: string; name: string; error: string };

export type PullBanner = {
  /** Changes when the failure does, so a dismissed banner stays gone only while it's the same. */
  id: string;
  kind: Exclude<PullProblem, "notGithub">;
  /** One plain sentence, never a command line. */
  say: string;
  hint?: string;
  /** The raw errors, for the Details disclosure. */
  details: string;
  keys: string[];
};

const list = (names: string[]) => (names.length <= 3 ? names.join(", ") : `${names.slice(0, 3).join(", ")} and ${names.length - 3} more`);

function sayFor(kind: PullBanner["kind"], fails: PullFailure[]): Pick<PullBanner, "say" | "hint"> {
  const names = [...new Set(fails.map((f) => f.name))];
  switch (kind) {
    case "notFound": {
      const repos = [...new Set(fails.map((f) => repoIn(f.error) ?? f.name))];
      return {
        say: `GitHub says it can't see ${list(repos)}.`,
        hint: "The gh account you're signed in as may not have access to it. Check with gh auth status.",
      };
    }
    case "noRemote":
      return {
        say: `${list(names)} ${names.length === 1 ? "has" : "have"} no GitHub remote, so there are no pull requests to list.`,
        hint: "Add one with git remote add origin <url>, or hide it from this list.",
      };
    case "signedOut":
      return { say: "The GitHub CLI isn't signed in, so pull requests can't be listed.", hint: "Run gh auth login in a terminal." };
    case "noGh":
      return { say: "The GitHub CLI isn't installed, so pull requests can't be listed.", hint: "Install it from cli.github.com, then run gh auth login." };
    case "rateLimit":
      return { say: "GitHub is limiting requests right now.", hint: "Wait a few minutes and refresh." };
    case "offline":
      return { say: "Couldn't reach GitHub.", hint: "Check your connection and refresh." };
    case "other":
      return { say: `Couldn't list pull requests for ${list(names)}.`, hint: "Open Details for what GitHub said." };
  }
}

/** One banner per kind of failure, so five projects failing the same way is one message. */
export function pullBanners(failures: PullFailure[]): PullBanner[] {
  const groups = new Map<PullBanner["kind"], PullFailure[]>();
  for (const f of failures) {
    const kind = pullProblem(f.error);
    if (kind !== "notGithub") groups.set(kind, [...(groups.get(kind) ?? []), f]);
  }
  return [...groups].map(([kind, fails]) => {
    const details = fails.map((f) => `${f.name}: ${f.error}`).join("\n\n");
    return { id: `${kind}|${details}`, kind, ...sayFor(kind, fails), details, keys: fails.map((f) => f.key) };
  });
}
