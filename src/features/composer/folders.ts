/** An address git can clone: owner/name on GitHub, or an https, ssh or git@ link. The backend checks it again. */
const REPO_TEXT = /^(https:\/\/|ssh:\/\/|git@)\S+$|^[\w.-]+\/[\w.-]+$/i;
/** A folder path on Windows, macOS or Linux. */
const PATH_TEXT = /^([A-Za-z]:[\\/]|\/|~[\\/]?|\\\\)/;
const RECENT_SHOWN = 6;
const DAY_MS = 86_400_000;

export const isRepoText = (text: string) => REPO_TEXT.test(text);
export const isPathText = (text: string) => PATH_TEXT.test(text);

/**
 * How well `name` matches `query`, lower is better: the query as written beats its letters found
 * in order with gaps ("swsh" for "sweatshop"). Undefined when the letters aren't all there.
 */
function fuzzyScore(name: string, query: string): number | undefined {
  const at = name.indexOf(query);
  if (at >= 0) return at;
  let from = 0;
  let gaps = 0;
  for (const letter of query.replace(/\s+/g, "")) {
    const found = name.indexOf(letter, from);
    if (found < 0) return undefined;
    gaps += found - from;
    from = found + 1;
  }
  return 1000 + gaps;
}

/** The items whose text fuzzy-matches `query` (already lower case), best first; all of them when it's empty. */
export function fuzzy<T>(items: readonly T[], query: string, textOf: (item: T) => string): T[] {
  if (!query) return [...items];
  return items
    .flatMap((item) => {
      const score = fuzzyScore(textOf(item).toLowerCase(), query);
      return score === undefined ? [] : [{ item, score }];
    })
    .sort((a, b) => a.score - b.score)
    .map((m) => m.item);
}

export const matching = (names: readonly string[], query: string) => fuzzy(names, query, (n) => n);

export const recentMatching = (recent: readonly string[], query: string) => matching(recent, query).slice(0, RECENT_SHOWN);

/** The parent of a full path on another machine, which always uses `/`. */
export const farParent = (path: string) => path.replace(/\/[^/]+\/?$/, "") || "/";
export const farJoin = (dir: string, name: string) => `${dir.replace(/\/$/, "")}/${name}`;

/** A path on another machine with its home folder written as `~`. */
export function farShown(path: string, home: string): string {
  if (home && path.startsWith(`${home}/`)) return `~${path.slice(home.length)}`;
  return path === home ? "~" : path;
}

/** Typed text as a full path on another machine, `~` meaning its home; "" when it isn't a path. */
export function farPath(text: string, home: string): string {
  if (text.startsWith("/")) return text;
  if (text.startsWith("~/") && home) return farJoin(home, text.slice(2));
  return text === "~" ? home : "";
}

/** When a repo was last pushed to, short: "today", "12d ago", "3mo ago", "2y ago". */
export function pushedAgo(iso: string | null, now = Date.now()): string {
  if (!iso) return "";
  const days = Math.floor((now - Date.parse(iso)) / DAY_MS);
  if (Number.isNaN(days)) return "";
  if (days < 1) return "today";
  if (days < 30) return `${days}d ago`;
  if (days < 365) return `${Math.floor(days / 30)}mo ago`;
  return `${Math.floor(days / 365)}y ago`;
}
