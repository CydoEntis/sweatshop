import { describe, expect, it } from "vitest";
import { firstLines, lineCount, parseDiff } from "./unifiedDiff";

describe("parseDiff", () => {
  it("numbers each side's lines from the hunk header", () => {
    const hunks = parseDiff("@@ -10,3 +10,4 @@ fn main() {\n a\n-b\n+c\n+d\n e\n\\ No newline at end of file\n");
    expect(hunks).toHaveLength(1);
    expect(hunks[0]?.context).toBe("fn main() {");
    expect(hunks[0]?.lines).toEqual([
      { kind: "ctx", text: "a", old: 10, new: 10 },
      { kind: "del", text: "b", old: 11 },
      { kind: "add", text: "c", new: 11 },
      { kind: "add", text: "d", new: 12 },
      { kind: "ctx", text: "e", old: 12, new: 13 },
    ]);
  });

  it("reads several hunks and a new file", () => {
    const hunks = parseDiff("@@ -0,0 +1,2 @@\n+x\n+y\n@@ -5 +7 @@\n-z\n");
    expect(hunks.map((h) => [h.oldStart, h.newStart])).toEqual([[0, 1], [5, 7]]);
    expect(lineCount(hunks)).toBe(3);
  });

  it("keeps an empty context line", () => {
    expect(parseDiff("@@ -1,2 +1,2 @@\n \n-a\n+b\n")[0]?.lines[0]).toEqual({ kind: "ctx", text: "", old: 1, new: 1 });
  });

  it("keeps only the first lines across hunks", () => {
    const hunks = parseDiff("@@ -1,2 +1,2 @@\n-a\n+b\n@@ -9 +9 @@\n-c\n+d\n");
    expect(firstLines(hunks, 3).map((h) => h.lines.map((l) => l.text))).toEqual([["a", "b"], ["c"]]);
    expect(firstLines(hunks, 2)).toHaveLength(1);
    expect(lineCount(firstLines(hunks, Infinity))).toBe(4);
  });
});
