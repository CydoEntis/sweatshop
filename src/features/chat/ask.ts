import type { Project, Reply } from "../../shared/types";

/** One choice in a question the foreman asks. */
type AskOption = { label: string; description?: string };

/** A question with choices, asked at the end of a reply; the boss picks one or types their own. */
export type Ask = { question: string; options: AskOption[]; multiSelect: boolean };

/** The fenced block an agent asks in; the same for Claude Code and Codex, here or on another machine. */
const FENCE = "```sweatshop-ask";

const MAX_OPTIONS = 6;
const MAX_QUESTION = 600;
const MAX_LABEL = 140;
const MAX_DESCRIPTION = 400;

/** Goes ahead of a session's first order, so the agent knows how to ask. */
export const ASK_RULES = `When you need the boss to choose before you go on, end your reply with a question block and stop there. Sweatshop shows it as a picker the boss answers with the arrow keys, a number or a click, or by typing their own answer:

${FENCE}
{"question": "Which database should the app use?", "options": [{"label": "Postgres", "description": "Best if it will grow"}, {"label": "SQLite", "description": "One file, nothing to run"}], "multiSelect": false}
\`\`\`

Give 2 to 4 options, the one you recommend first, with short labels. Don't add an "Other" option; typing their own is always offered. Set multiSelect to true when several can be picked. Ask only when you need a decision, one block per reply, at the very end. Don't use any other tool to ask questions.

When the boss asks you a question, the first sentence of your reply is the answer. Say what you were in the middle of afterwards, never before it. Don't open with a status update on earlier work.`;

const text = (v: unknown, max: number): string | undefined => (typeof v === "string" && v.trim() && v.length <= max ? v.trim() : undefined);

/** Reads a question block's JSON; anything malformed is no question, never a broken picker. */
export function readAsk(json: string): Ask | undefined {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return undefined;
  }
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, unknown>;
  const question = text(r.question, MAX_QUESTION);
  if (!question || !Array.isArray(r.options)) return undefined;
  const options = r.options.slice(0, MAX_OPTIONS).map(readOption);
  if (options.length === 0 || !options.every((o): o is AskOption => o !== undefined)) return undefined;
  return { question, options, multiSelect: r.multiSelect === true };
}

/** An option is its label as a string, or an object with a label and maybe a description. */
function readOption(o: unknown): AskOption | undefined {
  const fields = typeof o === "object" && o ? (o as Record<string, unknown>) : undefined;
  const label = text(typeof o === "string" ? o : fields?.label, MAX_LABEL);
  if (!label) return undefined;
  const description = fields && text(fields.description, MAX_DESCRIPTION);
  return description ? { label, description } : { label };
}

/**
 * A reply's words without its question block, and the question in it. While the reply is still
 * coming in, a block that has started is hidden until it's whole. A block that isn't valid stays
 * in the words, so nothing the agent wrote is lost.
 */
export function splitAsk(words: string): { text: string; ask?: Ask } {
  const start = words.lastIndexOf(FENCE);
  if (start < 0) return { text: words };
  const bodyStart = start + FENCE.length;
  const end = words.indexOf("```", bodyStart);
  if (end < 0) return { text: words.slice(0, start).trimEnd() };
  const ask = readAsk(words.slice(bodyStart, end));
  if (!ask) return { text: words };
  return { text: `${words.slice(0, start)}${words.slice(end + 3)}`.trim(), ask };
}

/** The question waiting on the boss: the last reply's, once it's done. Notes under it don't answer it. */
export function pendingAsk(p: Project): { reply: Reply; ask: Ask } | undefined {
  const last = p.messages.findLast((m) => m.kind !== "sys" && m.kind !== "card");
  if (!last || last.kind !== "reply" || !last.done || last.error || last.cut || last.handover) return undefined;
  const { ask } = splitAsk(last.text);
  return ask && { reply: last, ask };
}

/** What goes back to the agent: the picked labels, or the boss's own words. */
export function answerText(ask: Ask, picked: number[], own: string): string {
  const typed = own.trim();
  if (typed) return typed;
  return picked
    .map((i) => ask.options[i]?.label)
    .filter(Boolean)
    .join(", ");
}
