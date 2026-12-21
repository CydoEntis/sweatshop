import { describe, expect, it } from "vitest";
import { flatten, parseInline, parseMarkdown } from "./parseMarkdown";

describe("parseMarkdown", () => {
  it("reads a table with alignment, inline code and a pipe inside a cell", () => {
    const blocks = parseMarkdown("| Area | Result |\n|---|:-:|\n| CLI | `a \\| b` fails |\n| Docs | **Stale** |");
    expect(blocks).toHaveLength(1);
    const t = blocks[0];
    if (t?.k !== "table") throw new Error("expected a table");
    expect(t.align).toEqual([undefined, "center"]);
    expect(t.head.map(flatten)).toEqual(["Area", "Result"]);
    expect(t.rows.map((r) => r.map(flatten))).toEqual([
      ["CLI", "a | b fails"],
      ["Docs", "Stale"],
    ]);
  });

  it("reads headings, paragraphs, rules and fenced code", () => {
    const blocks = parseMarkdown("## Low\nfirst line\nsecond line\n\n---\n```ts\nconst a = 1;\n```");
    expect(blocks.map((b) => b.k)).toEqual(["h", "p", "hr", "code"]);
    expect(blocks[1]?.k === "p" && flatten(blocks[1].kids)).toBe("first line\nsecond line");
    expect(blocks[3]).toEqual({ k: "code", lang: "ts", text: "const a = 1;" });
  });

  it("nests lists, keeps task boxes and the ordered start", () => {
    const blocks = parseMarkdown("3. one\n4. two\n   - inner\n   - [x] done\n\n- after");
    expect(blocks.map((b) => b.k)).toEqual(["list", "list"]);
    const list = blocks[0];
    if (list?.k !== "list") throw new Error("expected a list");
    expect(list.ordered).toBe(true);
    expect(list.start).toBe(3);
    const inner = list.items[1]?.blocks[0];
    if (inner?.k !== "list") throw new Error("expected a nested list");
    expect(inner.items.map((it) => [flatten(it.kids), it.task])).toEqual([
      ["inner", undefined],
      ["done", true],
    ]);
  });

  it("carries on an item's text on the next indented line", () => {
    const list = parseMarkdown("- **Help text:**\n  undo is wrong")[0];
    expect(list?.k === "list" && flatten(list.items[0]?.kids ?? [])).toBe("Help text:\nundo is wrong");
  });

  it("reads quotes", () => {
    expect(parseMarkdown("> careful\n> now")).toEqual([{ k: "quote", blocks: [{ k: "p", kids: [{ k: "text", text: "careful\nnow" }] }] }]);
  });
});

describe("parseInline", () => {
  it("reads bold around code, italics, strikethrough and links", () => {
    expect(parseInline("**10. `chm --version` prints** _really_ ~~old~~ [docs](https://x.dev) https://a.b/c.")).toEqual([
      { k: "b", kids: [{ k: "text", text: "10. " }, { k: "code", text: "chm --version" }, { k: "text", text: " prints" }] },
      { k: "text", text: " " },
      { k: "i", kids: [{ k: "text", text: "really" }] },
      { k: "text", text: " " },
      { k: "s", kids: [{ k: "text", text: "old" }] },
      { k: "text", text: " " },
      { k: "link", href: "https://x.dev", kids: [{ k: "text", text: "docs" }] },
      { k: "text", text: " " },
      { k: "link", href: "https://a.b/c", kids: [{ k: "text", text: "https://a.b/c" }] },
      { k: "text", text: "." },
    ]);
  });

  it("leaves snake_case and lone stars alone", () => {
    expect(flatten(parseInline("set max_tokens_per_call and 2 * 3"))).toBe("set max_tokens_per_call and 2 * 3");
    expect(parseInline("set max_tokens_per_call")).toEqual([{ k: "text", text: "set max_tokens_per_call" }]);
  });
});
