export function compactNumber(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(n >= 10_000 ? 0 : 1)}k`;
  return String(n);
}

export const dollars = (n: number) => `$${n.toFixed(n >= 100 ? 0 : 2)}`;

export function folderName(path: string | undefined): string {
  if (!path) return "";
  const parts = path.split(/[\\/]/).filter(Boolean);
  return parts.at(-1) ?? path;
}


/** A folder path for a label: the home folder becomes ~, so the part that names the project stays visible. */
/** The folder a path sits in, on any OS: "C:\\dev\\app" → "C:\\dev". */
export function parentFolder(path: string): string {
  const trimmed = path.replace(/[\\/]+$/, "");
  const cut = Math.max(trimmed.lastIndexOf("/"), trimmed.lastIndexOf("\\"));
  if (cut < 0) return trimmed;
  if (cut === 0) return trimmed.slice(0, 1);
  // Keep the root's separator: "C:\\" and "/" are folders, "C:" and "" are not.
  return /^[A-Za-z]:$/.test(trimmed.slice(0, cut)) ? trimmed.slice(0, cut + 1) : trimmed.slice(0, cut);
}

export function homePath(path: string): string {
  return path.replace(/^\/(?:home|Users)\/[^/]+(?=\/|$)/, "~").replace(/^[A-Za-z]:\\Users\\[^\\]+(?=\\|$)/i, "~");
}

export const withCommas = (n: number) => Math.round(n).toLocaleString("en-US");

/** "14:02", for the chat's timestamps. */
export function clock(date = new Date()): string {
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

/** Where git.rs puts a worktree: beside the project, in "<name>.worktrees/<branch>". */
export function worktreePreview(root: string, branch: string): string {
  const sep = root.includes("\\") ? "\\" : "/";
  const trimmed = root.replace(/[\\/]+$/, "");
  const cut = Math.max(trimmed.lastIndexOf("/"), trimmed.lastIndexOf("\\"));
  const parent = cut >= 0 ? trimmed.slice(0, cut) : trimmed;
  return `${parent}${sep}${folderName(trimmed)}.worktrees${sep}${branch.replace(/\//g, "-")}`;
}

/** A path shown relative to the project folder, when it sits inside it. */
export function relativeTo(folder: string, path: string): string {
  if (!folder || !path.startsWith(folder)) return path;
  return path.slice(folder.length).replace(/^[\\/]+/, "") || path;
}

/** Drops the project folder from every path in a line, so actions read `Edit · src/a.ts`. */
export function shortPaths(text: string, folder: string): string {
  const root = folder.replace(/[\\/]+$/, "");
  if (!root) return text;
  return text.split(`${root}\\`).join("").split(`${root}/`).join("");
}
