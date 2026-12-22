/** What a bit of inline code is, so it can be coloured like code instead of shown as one grey chip. */
export type CodeKind = "path" | "url" | "const" | "command" | "plain";

const FILE_EXT = /\.[A-Za-z][A-Za-z0-9]{0,5}$/;
const COMMANDS = /^(git|pnpm|npm|npx|yarn|cargo|rustc|node|bun|deno|python3?|pip|go|make|docker|gh|curl|ls|cd|cat|rm|mv|cp|sudo|chmod|systemctl|tauri|vite|vitest)\s/;

export function codeKind(text: string): CodeKind {
  const t = text.trim();
  if (/^https?:\/\/\S+$/.test(t)) return "url";
  if (COMMANDS.test(t) || /^--?[A-Za-z][\w-]*(=\S*)?$/.test(t)) return "command";
  if (/^[A-Z][A-Z0-9_]{2,}$/.test(t)) return "const";
  if (!/\s/.test(t) && (t.includes("/") || (FILE_EXT.test(t) && /[A-Za-z]/.test(t.split(".")[0] ?? "")))) return "path";
  return "plain";
}

/** A command split into its program, its flags and the rest. */
export function commandParts(text: string): { kind: "cmd" | "flag" | "arg"; text: string }[] {
  const out: { kind: "cmd" | "flag" | "arg"; text: string }[] = [];
  text.split(/(\s+)/).forEach((w, i) => {
    if (!w) return;
    if (/^\s+$/.test(w)) out.push({ kind: "arg", text: w });
    else out.push({ kind: i === 0 ? "cmd" : /^--?[A-Za-z]/.test(w) ? "flag" : "arg", text: w });
  });
  return out;
}

export type LogToken = { kind: "path" | "url" | "quote" | "num" | "bad" | "text"; text: string };

const LOG = /(https?:\/\/[^\s)`'"]+)|((?:~|\.{1,2})?(?:\/[\w.@+\-]+){2,}\/?)|(`[^`\n]+`|'[^'\n]+'|"[^"\n]+")|\b(fatal|error|failed|failure|panic|denied|aborted|refused|undefined|cannot|could not|couldn't|no version|not found)\b|\b(\d+(?:\.\d+)?)\b/gi;

/** Error and log text split into the bits worth colouring: paths, links, quoted names, the words that say it went wrong, and numbers. */
export function tokenizeLog(text: string): LogToken[] {
  const out: LogToken[] = [];
  let at = 0;
  for (const m of text.matchAll(LOG)) {
    const i = m.index ?? 0;
    if (i > at) out.push({ kind: "text", text: text.slice(at, i) });
    out.push({ kind: m[1] ? "url" : m[2] ? "path" : m[3] ? "quote" : m[4] ? "bad" : "num", text: m[0] });
    at = i + m[0].length;
  }
  if (at < text.length) out.push({ kind: "text", text: text.slice(at) });
  return out;
}
