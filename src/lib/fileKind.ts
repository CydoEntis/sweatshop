/** What a file is, from its name: a short badge, its colour, and the language to highlight it as. */
export type FileKind = { badge: string; color: string; lang?: string };

const TS = "#4FA3E8";
const JS = "#F2C94C";
const RUST = "#E2733C";
const PY = "#5DA9E9";
const GO = "#4CC7D6";
const STYLE = "#C77DFF";
const MARKUP = "#FF7A59";
const DATA = "#E8B04B";
const CONFIG = "#9AA5B1";
const SHELL = "#6FCF73";
const DOCS = "#B8C4CF";
const IMAGE = "#E26FA8";
const PLAIN = "#8C8276";

/** By extension, lower case. */
const BY_EXT: Record<string, FileKind> = {
  ts: { badge: "TS", color: TS, lang: "typescript" },
  tsx: { badge: "TSX", color: TS, lang: "typescript" },
  mts: { badge: "TS", color: TS, lang: "typescript" },
  cts: { badge: "TS", color: TS, lang: "typescript" },
  js: { badge: "JS", color: JS, lang: "javascript" },
  jsx: { badge: "JSX", color: JS, lang: "javascript" },
  mjs: { badge: "JS", color: JS, lang: "javascript" },
  cjs: { badge: "JS", color: JS, lang: "javascript" },
  rs: { badge: "RS", color: RUST, lang: "rust" },
  py: { badge: "PY", color: PY, lang: "python" },
  go: { badge: "GO", color: GO, lang: "go" },
  java: { badge: "JV", color: "#E76F51", lang: "java" },
  kt: { badge: "KT", color: "#A97BFF", lang: "kotlin" },
  swift: { badge: "SW", color: "#F05138", lang: "swift" },
  c: { badge: "C", color: "#7C9CBF", lang: "c" },
  h: { badge: "H", color: "#7C9CBF", lang: "c" },
  cpp: { badge: "C++", color: "#5C8DBC", lang: "cpp" },
  hpp: { badge: "H++", color: "#5C8DBC", lang: "cpp" },
  cs: { badge: "C#", color: "#8F6FD8", lang: "csharp" },
  rb: { badge: "RB", color: "#E0475B", lang: "ruby" },
  php: { badge: "PHP", color: "#8892BF", lang: "php" },
  lua: { badge: "LUA", color: "#6C7EE0", lang: "lua" },
  luau: { badge: "LUA", color: "#6C7EE0", lang: "lua" },
  sql: { badge: "SQL", color: DATA, lang: "sql" },
  css: { badge: "CSS", color: STYLE, lang: "css" },
  scss: { badge: "SCSS", color: STYLE, lang: "scss" },
  html: { badge: "<>", color: MARKUP, lang: "xml" },
  xml: { badge: "<>", color: MARKUP, lang: "xml" },
  svg: { badge: "SVG", color: IMAGE, lang: "xml" },
  vue: { badge: "VUE", color: "#41B883", lang: "xml" },
  json: { badge: "{}", color: DATA, lang: "json" },
  jsonc: { badge: "{}", color: DATA, lang: "json" },
  yaml: { badge: "YML", color: CONFIG, lang: "yaml" },
  yml: { badge: "YML", color: CONFIG, lang: "yaml" },
  toml: { badge: "TOML", color: CONFIG, lang: "ini" },
  ini: { badge: "INI", color: CONFIG, lang: "ini" },
  env: { badge: "ENV", color: CONFIG, lang: "ini" },
  lock: { badge: "LOCK", color: PLAIN },
  sh: { badge: "$", color: SHELL, lang: "bash" },
  bash: { badge: "$", color: SHELL, lang: "bash" },
  zsh: { badge: "$", color: SHELL, lang: "bash" },
  ps1: { badge: "PS", color: "#5391FE", lang: "powershell" },
  psm1: { badge: "PS", color: "#5391FE", lang: "powershell" },
  bat: { badge: "BAT", color: SHELL, lang: "dos" },
  cmd: { badge: "CMD", color: SHELL, lang: "dos" },
  md: { badge: "MD", color: DOCS, lang: "markdown" },
  mdx: { badge: "MDX", color: DOCS, lang: "markdown" },
  txt: { badge: "TXT", color: PLAIN },
  png: { badge: "IMG", color: IMAGE },
  jpg: { badge: "IMG", color: IMAGE },
  jpeg: { badge: "IMG", color: IMAGE },
  gif: { badge: "IMG", color: IMAGE },
  webp: { badge: "IMG", color: IMAGE },
  ico: { badge: "ICO", color: IMAGE },
};

/** Files known by their whole name. */
const BY_NAME: Record<string, FileKind> = {
  dockerfile: { badge: "DKR", color: "#2496ED", lang: "dockerfile" },
  makefile: { badge: "MK", color: CONFIG, lang: "makefile" },
  ".gitignore": { badge: "GIT", color: "#F05033", lang: "bash" },
  ".gitattributes": { badge: "GIT", color: "#F05033" },
  "cargo.toml": { badge: "RS", color: RUST, lang: "ini" },
  "cargo.lock": { badge: "LOCK", color: RUST },
  "package.json": { badge: "NPM", color: "#CB3837", lang: "json" },
  license: { badge: "LIC", color: DOCS },
};

const UNKNOWN: FileKind = { badge: "", color: PLAIN };

export function fileKind(path: string): FileKind {
  const name = (path.split(/[\\/]/).at(-1) ?? path).toLowerCase();
  const named = BY_NAME[name];
  if (named) return named;
  const dot = name.lastIndexOf(".");
  // ".env.local" and the like are env files; a leading dot alone isn't an extension.
  if (name.startsWith(".env")) return BY_EXT.env ?? UNKNOWN;
  if (dot <= 0) return UNKNOWN;
  return BY_EXT[name.slice(dot + 1)] ?? UNKNOWN;
}

/** A path split into the folder part, drawn quieter, and the file's own name. */
export function splitPath(path: string): { dir: string; name: string } {
  const cut = Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\"));
  return cut < 0 ? { dir: "", name: path } : { dir: path.slice(0, cut + 1), name: path.slice(cut + 1) };
}
