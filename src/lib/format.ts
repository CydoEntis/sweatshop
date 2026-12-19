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

/** The folder a path sits in, on any OS: "C:\\dev\\app" → "C:\\dev". */
export function parentFolder(path: string): string {
  const trimmed = path.replace(/[\\/]+$/, "");
  const cut = Math.max(trimmed.lastIndexOf("/"), trimmed.lastIndexOf("\\"));
  if (cut < 0) return trimmed;
  if (cut === 0) return trimmed.slice(0, 1);
  // Keep the root's separator: "C:\\" and "/" are folders, "C:" and "" are not.
  return /^[A-Za-z]:$/.test(trimmed.slice(0, cut)) ? trimmed.slice(0, cut + 1) : trimmed.slice(0, cut);
}

/** A folder path for a label: the home folder becomes ~, so the part that names the project stays visible. */
export function homePath(path: string): string {
  return path.replace(/^\/(?:home|Users)\/[^/]+(?=\/|$)/, "~").replace(/^[A-Za-z]:\\Users\\[^\\]+(?=\\|$)/i, "~");
}

/** Project colours: warm and cool enough apart that two neighbours rarely look alike. */
export const FOLDER_COLORS = ["#F5A030", "#7FB0FF", "#6FD6A8", "#B9A3F5", "#FF7AA8", "#F5C542", "#5FD3E0"] as const;
export const NO_FOLDER_COLOR = "#6F665B";

/** A project's colour, the same every time for the same name, so its folder is spotted at a glance. */
export function folderColor(name: string): string {
  if (!name) return NO_FOLDER_COLOR;
  let hash = 7;
  for (const ch of name) hash = (Math.imul(hash, 31) + (ch.codePointAt(0) ?? 0)) >>> 0;
  return FOLDER_COLORS[hash % FOLDER_COLORS.length] ?? NO_FOLDER_COLOR;
}

/** "now", "4m", "2h", "3d": how long ago, as short as a sidebar needs. */
export function shortAgo(ms: number): string {
  if (ms < 60_000) return "now";
  if (ms < 3_600_000) return `${Math.floor(ms / 60_000)}m`;
  if (ms < 86_400_000) return `${Math.floor(ms / 3_600_000)}h`;
  return `${Math.floor(ms / 86_400_000)}d`;
}

/** "3:07": minutes and seconds, for how long a shift has run. */
export function minSec(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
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
