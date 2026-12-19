import { describe, expect, it } from "vitest";
import { richParts } from "./Chat";

describe("richParts", () => {
  it("splits code, bold and fenced blocks", () => {
    expect(richParts("Run `pnpm test` **now**\n```ts\nconst a = 1;\n```\ndone")).toEqual([
      { kind: "text", text: "Run " },
      { kind: "code", text: "pnpm test" },
      { kind: "text", text: " " },
      { kind: "bold", text: "now" },
      { kind: "text", text: "\n" },
      { kind: "block", text: "const a = 1;" },
      { kind: "text", text: "\ndone" },
    ]);
  });
});
