import { describe, expect, it } from "vitest";
import { canHighlight, highlightHtml } from "./highlight";

describe("highlightHtml", () => {
  it("marks tokens in a known language and knows fence aliases", () => {
    expect(highlightHtml("const a = 1;", "ts")).toContain('<span class="hljs-keyword">const</span>');
    expect(canHighlight("toml")).toBe(true);
    expect(canHighlight("klingon")).toBe(false);
  });

  it("never lets markup from the code through", () => {
    const evil = '<img src=x onerror="alert(1)">';
    for (const lang of ["xml", "typescript", undefined]) expect(highlightHtml(evil, lang)).not.toContain("<img");
  });
});
