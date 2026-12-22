/** How a finished reply reads: working notes set apart from the answer, and an "In short" line. Pure. */

const WORDS = /^(?:tl;?dr|in short|short version|bottom line|summary|verdict)\b/i;
const LONG = 900;
const MAX_SHORT = 220;

/**
 * The words said before the last tool call are working notes, one per stretch between tool calls;
 * the words after it are the answer. Without marks, tool calls or any words after them, everything is the answer.
 */
export function narrate(text: string, marks: readonly number[] | undefined): { notes: string[]; answer: string } {
  let prev = 0;
  const cuts: number[] = [];
  for (const at of marks ?? []) {
    if (at > prev && at < text.length) cuts.push((prev = at));
  }
  const last = cuts.at(-1);
  if (last === undefined || !text.slice(last).trim()) return { notes: [], answer: text };
  const notes = cuts.map((to, i) => text.slice(cuts[i - 1] ?? 0, to).trim()).filter(Boolean);
  return { notes, answer: text.slice(last).replace(/^\s+/, "") };
}

/** Markdown marks off a line, links kept as their words. */
const plain = (md: string) =>
  md
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[*_`~]+/g, "")
    .replace(/\s+/g, " ")
    .trim();

function firstSentence(line: string): string {
  const end = line.search(/[.!?](\s|$)/);
  const one = end === -1 ? line : line.slice(0, end + 1);
  return one.length > MAX_SHORT ? `${one.slice(0, MAX_SHORT - 1).trimEnd()}…` : one;
}

type Block = { kind: "prose" | "heading" | "list" | "fence" | "table"; text: string };

function blocks(md: string): Block[] {
  const out: Block[] = [];
  let fence = false;
  for (const raw of md.split("\n")) {
    const t = raw.trim();
    if (/^(```|~~~)/.test(t)) {
      fence = !fence;
      out.push({ kind: "fence", text: t });
    } else if (fence || !t || /^(-{3,}|\*{3,}|_{3,}|>)/.test(t)) continue;
    else if (/^#{1,6}\s/.test(t)) out.push({ kind: "heading", text: t });
    else if (/^([-*+]|\d+[.)])\s/.test(t)) out.push({ kind: "list", text: t });
    else if (t.startsWith("|")) out.push({ kind: "table", text: t });
    else out.push({ kind: "prose", text: t });
  }
  return out;
}

/**
 * One short line to read first, from the answer alone: a labelled lead-in ("Bottom line: ...", "**TL;DR** ...")
 * wherever it sits, else the first sentence of prose that is buried under a heading, list, table or code.
 * Long or structured answers only, and never a line the answer already opens with.
 */
export function summaryOf(answer: string): string | undefined {
  const bs = blocks(answer);
  const lists = bs.filter((b, i) => b.kind === "list" && bs[i - 1]?.kind !== "list").length;
  const heads = bs.filter((b) => b.kind === "heading").length;
  if (answer.length < LONG && heads + lists < 2) return undefined;
  const lead = bs.findIndex((b) => b.kind === "prose" && WORDS.test(plain(b.text)));
  const at = lead !== -1 ? lead : bs.findIndex((b) => b.kind === "prose");
  const prose = bs[at];
  if (!prose || (lead === -1 && at === 0)) return undefined;
  const line = plain(prose.text).replace(WORDS, "").replace(/^[\s:.\-–—]+/, "");
  const short = firstSentence(line.charAt(0).toUpperCase() + line.slice(1));
  return short.length >= 12 ? short : undefined;
}
