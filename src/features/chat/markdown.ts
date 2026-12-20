/**
 * The Markdown the agents write, read into plain data for the chat to draw: headings, paragraphs,
 * lists, tables, quotes, rules and fenced code, with code, bold, italic, strikethrough and links
 * inside. Nothing here becomes HTML, so an agent's text can never inject markup into the app.
 */

export type Inline =
  | { k: "text"; text: string }
  | { k: "code"; text: string }
  | { k: "b" | "i" | "s"; kids: Inline[] }
  | { k: "link"; href: string; kids: Inline[] };

export type Align = "left" | "center" | "right" | undefined;

export type ListItem = { kids: Inline[]; task?: boolean; blocks: Block[] };

export type Block =
  | { k: "p"; kids: Inline[] }
  | { k: "h"; level: number; kids: Inline[] }
  | { k: "code"; lang: string; text: string }
  | { k: "list"; ordered: boolean; start: number; items: ListItem[] }
  | { k: "table"; align: Align[]; head: Inline[][]; rows: Inline[][][] }
  | { k: "quote"; blocks: Block[] }
  | { k: "hr" };

const FENCE = /^\s*(`{3,}|~{3,})\s*([\w+#.-]*)/;
const HEADING = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;
const RULE = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/;
const ITEM = /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/;
const QUOTE = /^\s{0,3}>\s?/;
const TABLE_RULE = /^\s*\|?\s*:?-{1,}:?\s*(\|\s*:?-{1,}:?\s*)*\|?\s*$/;
const TASK = /^\[([ xX])\]\s+/;
/** Deeper than this, a quote or list inside a quote or list is read as plain text. */
const MAX_DEPTH = 8;

const indentOf = (line: string) => line.length - line.trimStart().length;
const isBlank = (line: string) => line.trim() === "";
const isTableStart = (lines: string[], i: number) => (lines[i] ?? "").includes("|") && TABLE_RULE.test(lines[i + 1] ?? "") && (lines[i + 1] ?? "").includes("-");

/** Does this line begin a block of its own, ending the paragraph above it? */
function startsBlock(lines: string[], i: number): boolean {
  const line = lines[i] ?? "";
  return FENCE.test(line) || HEADING.test(line) || RULE.test(line) || ITEM.test(line) || QUOTE.test(line) || isTableStart(lines, i);
}

export function parseMarkdown(text: string, depth = 0): Block[] {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const blocks: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i] ?? "";
    if (isBlank(line)) {
      i++;
      continue;
    }
    const fence = FENCE.exec(line);
    if (fence) {
      const mark = fence[1] ?? "```";
      const body: string[] = [];
      i++;
      while (i < lines.length && !(lines[i] ?? "").trim().startsWith(mark)) body.push(lines[i++] ?? "");
      i++;
      blocks.push({ k: "code", lang: fence[2] ?? "", text: body.join("\n") });
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading) {
      blocks.push({ k: "h", level: heading[1]?.length ?? 1, kids: parseInline(heading[2] ?? "") });
      i++;
      continue;
    }
    if (RULE.test(line)) {
      blocks.push({ k: "hr" });
      i++;
      continue;
    }
    if (isTableStart(lines, i)) {
      const head = splitRow(line);
      const align = splitRow(lines[i + 1] ?? "").map(alignOf);
      const rows: Inline[][][] = [];
      i += 2;
      while (i < lines.length && !isBlank(lines[i] ?? "") && (lines[i] ?? "").includes("|")) {
        const cells = splitRow(lines[i] ?? "");
        rows.push(head.map((_, c) => parseInline(cells[c] ?? "")));
        i++;
      }
      blocks.push({ k: "table", align: head.map((_, c) => align[c]), head: head.map((h) => parseInline(h)), rows });
      continue;
    }
    if (QUOTE.test(line) && depth < MAX_DEPTH) {
      const body: string[] = [];
      while (i < lines.length && QUOTE.test(lines[i] ?? "")) body.push((lines[i++] ?? "").replace(QUOTE, ""));
      blocks.push({ k: "quote", blocks: parseMarkdown(body.join("\n"), depth + 1) });
      continue;
    }
    if (ITEM.test(line) && depth < MAX_DEPTH) {
      const [list, next] = parseList(lines, i, depth);
      blocks.push(list);
      i = next;
      continue;
    }
    const para: string[] = [line.trim()];
    i++;
    while (i < lines.length && !isBlank(lines[i] ?? "") && !startsBlock(lines, i)) para.push((lines[i++] ?? "").trim());
    blocks.push({ k: "p", kids: parseInline(para.join("\n")) });
  }
  return blocks;
}

function parseList(lines: string[], from: number, depth: number): [Block, number] {
  const first = ITEM.exec(lines[from] ?? "");
  const base = first?.[1]?.length ?? 0;
  const ordered = /\d/.test(first?.[2] ?? "");
  const items: ListItem[] = [];
  let i = from;
  while (i < lines.length) {
    const m = ITEM.exec(lines[i] ?? "");
    if (!m || (m[1]?.length ?? 0) !== base || /\d/.test(m[2] ?? "") !== ordered) break;
    let text = m[3] ?? "";
    const task = TASK.exec(text);
    if (task) text = text.slice(task[0].length);
    i++;
    // Lines indented under the item belong to it: more text, or a list inside it.
    const sub: string[] = [];
    while (i < lines.length) {
      const l = lines[i] ?? "";
      if (isBlank(l)) {
        if (indentOf(lines[i + 1] ?? "") > base && !isBlank(lines[i + 1] ?? "")) {
          sub.push("");
          i++;
          continue;
        }
        break;
      }
      if (indentOf(l) <= base) break;
      sub.push(l);
      i++;
    }
    const cut = Math.min(...sub.filter((l) => !isBlank(l)).map(indentOf));
    const blocks = sub.length ? parseMarkdown(sub.map((l) => l.slice(Math.min(cut, indentOf(l)))).join("\n"), depth + 1) : [];
    // Plain text under an item continues the item's own line.
    const lead = blocks[0];
    if (lead?.k === "p" && sub[0] !== undefined && !isBlank(sub[0])) {
      text = `${text}\n${flatten(lead.kids)}`;
      blocks.shift();
    }
    items.push({ kids: parseInline(text), task: task ? task[1] !== " " : undefined, blocks });
  }
  return [{ k: "list", ordered, start: ordered ? Number.parseInt(first?.[2] ?? "1", 10) || 1 : 1, items }, i];
}

/** A table row's cells; `\|` is a pipe inside a cell. */
function splitRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, "").replace(/(?<!\\)\|$/, "");
  return trimmed.split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, "|"));
}

function alignOf(cell: string): Align {
  const left = cell.startsWith(":");
  const right = cell.endsWith(":");
  return left && right ? "center" : right ? "right" : left ? "left" : undefined;
}

const INLINE =
  /(`+)([\s\S]*?[^`])\1(?!`)|\*\*([\s\S]+?)\*\*|__([\s\S]+?)__|~~([\s\S]+?)~~|\*(?!\s)([^*\n]+?)\*|(?<![\p{L}\p{N}_])_(?!\s)([^_\n]+?)_(?![\p{L}\p{N}_])|\[([^\]\n]+)\]\(\s*([^)\s]+)\s*\)|(https?:\/\/[^\s<>()]+[^\s<>().,;:!?'"`*])/gu;

export function parseInline(text: string): Inline[] {
  const out: Inline[] = [];
  let at = 0;
  for (const m of text.matchAll(INLINE)) {
    const start = m.index ?? 0;
    if (start > at) out.push({ k: "text", text: text.slice(at, start) });
    at = start + m[0].length;
    if (m[1] !== undefined) out.push({ k: "code", text: (m[2] ?? "").replace(/^ (.+) $/, "$1") });
    else if (m[3] !== undefined || m[4] !== undefined) out.push({ k: "b", kids: parseInline(m[3] ?? m[4] ?? "") });
    else if (m[5] !== undefined) out.push({ k: "s", kids: parseInline(m[5]) });
    else if (m[6] !== undefined || m[7] !== undefined) out.push({ k: "i", kids: parseInline(m[6] ?? m[7] ?? "") });
    else if (m[8] !== undefined) out.push({ k: "link", href: m[9] ?? "", kids: parseInline(m[8]) });
    else out.push({ k: "link", href: m[10] ?? "", kids: [{ k: "text", text: m[10] ?? "" }] });
  }
  if (at < text.length) out.push({ k: "text", text: text.slice(at) });
  return out;
}

/** The words of some inline parts, without their formatting. */
export function flatten(parts: Inline[]): string {
  return parts.map((p) => (p.k === "text" || p.k === "code" ? p.text : flatten(p.kids))).join("");
}
