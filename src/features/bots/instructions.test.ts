import { describe, expect, it } from "vitest";
import { INSERTS, insertAt, matchInserts, slashAt, wordCount } from "./instructions";

const insert = (id: string) => INSERTS.find((i) => i.id === id)!;

describe("instructions", () => {
  it("count words, not spaces", () => {
    expect(wordCount("")).toBe(0);
    expect(wordCount("  \n ")).toBe(0);
    expect(wordCount("## Rules\n- Never push to main.")).toBe(5);
  });

  it("open the menu for a slash at the start of a line, with what's typed after it", () => {
    expect(slashAt("/", 1)).toEqual({ start: 0, query: "" });
    expect(slashAt("Intro\n/chec", 11)).toEqual({ start: 6, query: "chec" });
    expect(slashAt("a / b", 3)).toBeUndefined();
    expect(slashAt("/ rules and more", 16)).toBeUndefined();
    expect(slashAt("/rules\nnext", 11)).toBeUndefined();
  });

  it("filter the menu by what the label holds", () => {
    expect(matchInserts("").map((i) => i.id)).toEqual(["heading", "bullets", "checklist", "code", "how", "rules", "done"]);
    expect(matchInserts("do").map((i) => i.id)).toEqual(["done"]);
    expect(matchInserts("list").map((i) => i.id)).toEqual(["bullets", "checklist"]);
    expect(matchInserts("zzz")).toEqual([]);
  });

  it("replace the slash with a block and put the caret where typing goes on", () => {
    expect(insertAt("/", 1, insert("heading"))).toEqual({ text: "## ", caret: 3 });
    const after = insertAt("Intro\n/che\nTail", 10, insert("checklist"));
    expect(after.text).toBe("Intro\n- [ ] \nTail");
    expect(after.caret).toBe(12);
    expect(insertAt("/", 1, insert("code"))).toEqual({ text: "```\n\n```", caret: 4 });
  });

  it("insert a ready section with its first list item open", () => {
    expect(insertAt("/rul", 4, insert("rules")).text).toBe("## Rules\n- ");
    expect(insertAt("/", 1, insert("done")).text).toBe("## When they're done\n- ");
  });
});
