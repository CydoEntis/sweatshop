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

  it("answers the same code again, and keeps languages apart, once it is cached", () => {
    const first = highlightHtml("x = 1", "python");
    expect(highlightHtml("x = 1", "python")).toBe(first);
    expect(highlightHtml("x = 1", "bash")).not.toBe(first);
    for (let i = 0; i < 450; i++) highlightHtml(`let v${i} = ${i};`, "ts");
    expect(highlightHtml("x = 1", "python")).toBe(first);
  });
});
