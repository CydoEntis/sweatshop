import { describe, expect, it } from "vitest";
import { narrate, summaryOf } from "./replyShape";

describe("narrate", () => {
  it("keeps everything as the answer without marks", () => {
    expect(narrate("All of it.", undefined)).toEqual({ notes: [], answer: "All of it." });
  });

  it("sets the words before tool calls apart from the final answer", () => {
    const first = "Restarting the builders.\n\n";
    const second = "Checking logs.\n\n";
    const text = `${first}${second}The answer is 4.`;
    expect(narrate(text, [first.length, first.length + second.length])).toEqual({
      notes: ["Restarting the builders.", "Checking logs."],
      answer: "The answer is 4.",
    });
  });

  it("never hides the whole answer when nothing follows the last tool call", () => {
    const text = "Only words.";
    expect(narrate(text, [text.length])).toEqual({ notes: [], answer: text });
  });

  it("ignores marks that are out of order or past the text", () => {
    expect(narrate("a b", [0, 2, 1, 99])).toEqual({ notes: ["a"], answer: "b" });
  });
});

describe("summaryOf", () => {
  it("skips short plain replies", () => {
    expect(summaryOf("Done. It works now.")).toBeUndefined();
  });

  it("omits a line the answer already opens with", () => {
    expect(summaryOf("Found the bug in the handler. " + "More detail here. ".repeat(60))).toBeUndefined();
  });

  it("pulls a labelled lead-in from a long answer", () => {
    const text = "## Findings\n\n- one\n- two\n\n**Bottom line:** the cache key ignores the locale, so French users see English pages. Fix is one line.\n\nMore.";
    expect(summaryOf(text)).toBe("The cache key ignores the locale, so French users see English pages.");
  });

  it("surfaces the first prose under an opening heading", () => {
    const text = "## Result\n\nThe build passes after pinning the compiler.\n\n## Why\n\n- a\n- b";
    expect(summaryOf(text)).toBe("The build passes after pinning the compiler.");
  });

  it("ignores prose inside code fences", () => {
    expect(summaryOf("```\nnot this line at all\n```\n\n# A\n\n- x\n\n- y\n\nReal sentence here for you.")).toBe("Real sentence here for you.");
  });
});
