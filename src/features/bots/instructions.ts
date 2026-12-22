/**
 * A bot's instructions are a small Markdown document, typed in a plain textarea. A "/" at the
 * start of a line opens an Insert menu of blocks. Pure text; no I/O.
 */

/** Words as a reader counts them: Markdown marks like "##" and "-" on their own aren't words. */
export const wordCount = (text: string) => text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;

export type Insert = { id: string; label: string; hint: string; icon: string; text: string; /** Where the caret lands in `text`; the end when unset. */ caret?: number };

export const INSERTS: readonly Insert[] = [
  { id: "heading", label: "Heading", hint: "A section title", icon: "H", text: "## " },
  { id: "bullets", label: "Bulleted list", hint: "Simple list", icon: "•", text: "- " },
  { id: "checklist", label: "Checklist", hint: "Things to tick off", icon: "☐", text: "- [ ] " },
  { id: "code", label: "Code", hint: "A command or snippet", icon: "{}", text: "```\n\n```", caret: 4 },
  { id: "how", label: "How they work", hint: "Section with a list", icon: "§", text: "## How they work\n- " },
  { id: "rules", label: "Rules", hint: "Things they must not do", icon: "§", text: "## Rules\n- " },
  { id: "done", label: "When they're done", hint: "What to report back", icon: "§", text: "## When they're done\n- " },
];

/** The "/query" being typed at the start of the caret's line, if that is all the line holds so far. */
export function slashAt(text: string, caret: number): { start: number; query: string } | undefined {
  const start = text.lastIndexOf("\n", caret - 1) + 1;
  const typed = /^\/(?! )([\w' ]*)$/.exec(text.slice(start, caret));
  return typed ? { start, query: typed[1] ?? "" } : undefined;
}

/** The inserts whose label holds the query. */
export function matchInserts(query: string): Insert[] {
  const q = query.trim().toLowerCase();
  return INSERTS.filter((i) => i.label.toLowerCase().includes(q));
}

/** The text with the "/query" before the caret swapped for an insert, and where the caret goes. */
export function insertAt(text: string, caret: number, insert: Insert): { text: string; caret: number } {
  const start = slashAt(text, caret)?.start ?? caret;
  return { text: text.slice(0, start) + insert.text + text.slice(caret), caret: start + (insert.caret ?? insert.text.length) };
}
