/** One paragraph of what was sent: the boss's own words, a shouted line, or a standing order. */
export type MemoPart = { kind: "said" | "shout" | "order"; text: string };

/** Lines this short and all in capitals are read as shouting. */
const SHOUT_MAX_CHARS = 70;

function classify(paragraph: string): MemoPart {
  const shout = paragraph.length <= SHOUT_MAX_CHARS && paragraph === paragraph.toUpperCase();
  return { kind: shout ? "shout" : "order", text: paragraph };
}

const paragraphs = (text: string) =>
  text
    .split("\n\n")
    .map((p) => p.trim())
    .filter(Boolean);

/** Splits a sent prompt into the boss's words and the lines the rage dial added around them. */
export function memoParts(sent: string, original: string): MemoPart[] {
  const said = original.trim();
  const at = said ? sent.indexOf(said) : -1;
  if (at < 0) return [{ kind: "said", text: sent }];
  return [
    ...paragraphs(sent.slice(0, at)).map(classify),
    { kind: "said", text: said },
    ...paragraphs(sent.slice(at + said.length)).map(classify),
  ];
}

/** A piece of a reply: plain text, inline code, bold, or a fenced code block. */
export type RichPart = { kind: "text" | "code" | "bold" | "block"; text: string };

/** Just enough Markdown for chat replies; everything else stays plain text. */
export function richParts(text: string): RichPart[] {
  const parts: RichPart[] = [];
  text.split(/```/).forEach((chunk, i) => {
    if (i % 2 === 1) {
      // A fence's first line names the language; it isn't shown.
      const body = chunk.replace(/^[^\n]*\n/, "").replace(/\n$/, "");
      parts.push({ kind: "block", text: body });
      return;
    }
    for (const piece of chunk.split(/(`[^`\n]+`|\*\*[^*\n]+\*\*)/)) {
      if (!piece) continue;
      if (piece.startsWith("`") && piece.endsWith("`") && piece.length > 2)
        parts.push({ kind: "code", text: piece.slice(1, -1) });
      else if (piece.startsWith("**") && piece.endsWith("**") && piece.length > 4)
        parts.push({ kind: "bold", text: piece.slice(2, -2) });
      else parts.push({ kind: "text", text: piece });
    }
  });
  return parts;
}
