import { describe, expect, it } from "vitest";
import { memoParts, richParts } from "./memo";
import { DIRECTNESS } from "./rage";

describe("memoParts", () => {
  it("separates the boss's words from the added lines", () => {
    const sent = `LISTEN UP.\n\nfix the roads\n\n${DIRECTNESS}\n\nNO ESSAYS. RESULTS.`;
    expect(memoParts(sent, "fix the roads")).toEqual([
      { kind: "shout", text: "LISTEN UP." },
      { kind: "said", text: "fix the roads" },
      { kind: "order", text: DIRECTNESS },
      { kind: "shout", text: "NO ESSAYS. RESULTS." },
    ]);
  });

  it("keeps the boss's own paragraphs together", () => {
    expect(memoParts("LISTEN UP.\n\na\n\nb", "a\n\nb")).toEqual([
      { kind: "shout", text: "LISTEN UP." },
      { kind: "said", text: "a\n\nb" },
    ]);
  });

  it("shows everything as said when the words can't be found", () => {
    expect(memoParts("x", "y")).toEqual([{ kind: "said", text: "x" }]);
  });
});

describe("richParts", () => {
  it("finds inline code, bold and fenced blocks", () => {
    expect(richParts("run `npm test` **now**\n```sh\nnpm i\n```\ndone")).toEqual([
      { kind: "text", text: "run " },
      { kind: "code", text: "npm test" },
      { kind: "text", text: " " },
      { kind: "bold", text: "now" },
      { kind: "text", text: "\n" },
      { kind: "block", text: "npm i" },
      { kind: "text", text: "\ndone" },
    ]);
  });
});
