/** One line of a unified diff, with its line numbers on each side. */
export type DiffLine = { kind: "add" | "del" | "ctx"; text: string; old?: number; new?: number };

/** A run of changes: the "@@" header's starting lines, the function git saw it in, and its lines. */
export type Hunk = { oldStart: number; newStart: number; context: string; lines: DiffLine[] };

const HUNK_HEAD = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@ ?(.*)$/;

/** Reads the hunks of a unified diff. Lines before the first "@@" and "\ No newline" notes are skipped. */
export function parseDiff(text: string): Hunk[] {
  const hunks: Hunk[] = [];
  let hunk: Hunk | undefined;
  let oldNo = 0;
  let newNo = 0;
  const lines = text.split("\n");
  // The text ends with a newline, which leaves one empty string that is not a line of the file.
  if (lines.at(-1) === "") lines.pop();
  for (const line of lines) {
    const head = HUNK_HEAD.exec(line);
    if (head) {
      oldNo = Number(head[1]);
      newNo = Number(head[2]);
      hunk = { oldStart: oldNo, newStart: newNo, context: head[3] ?? "", lines: [] };
      hunks.push(hunk);
      continue;
    }
    if (!hunk || line.startsWith("\\")) continue;
    const body = line.slice(1);
    if (line.startsWith("+")) hunk.lines.push({ kind: "add", text: body, new: newNo++ });
    else if (line.startsWith("-")) hunk.lines.push({ kind: "del", text: body, old: oldNo++ });
    else hunk.lines.push({ kind: "ctx", text: body, old: oldNo++, new: newNo++ });
  }
  return hunks;
}

/** How many lines the hunks hold, for deciding how much to show at first. */
export const lineCount = (hunks: Hunk[]) => hunks.reduce((n, h) => n + h.lines.length, 0);

/** The hunks cut down to their first `budget` lines in all, for a long diff's first view. */
export function firstLines(hunks: Hunk[], budget: number): Hunk[] {
  const kept: Hunk[] = [];
  let left = budget;
  for (const h of hunks) {
    if (left <= 0) break;
    const lines = h.lines.slice(0, left);
    left -= lines.length;
    kept.push({ ...h, lines });
  }
  return kept;
}
