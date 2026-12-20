import { describe, expect, it } from "vitest";
import { answerText, readAsk, splitAsk } from "./ask";

const block = (json: string) => "Two ways to go.\n\n```sweatshop-ask\n" + json + "\n```";
const good = '{"question": "Which one?", "options": [{"label": "Postgres", "description": "Grows"}, "SQLite"], "multiSelect": false}';

describe("questions from the foreman", () => {
  it("takes the block out of the words and reads it", () => {
    expect(splitAsk(block(good))).toEqual({
      text: "Two ways to go.",
      ask: { question: "Which one?", options: [{ label: "Postgres", description: "Grows" }, { label: "SQLite" }], multiSelect: false },
    });
  });

  it("hides a block that is still coming in", () => {
    expect(splitAsk('Two ways.\n\n```sweatshop-ask\n{"question": "Wh')).toEqual({ text: "Two ways." });
  });

  it("leaves a broken block in the words, so nothing is lost", () => {
    const broken = block('{"question": "Which?", "options": []}');
    expect(splitAsk(broken)).toEqual({ text: broken });
    expect(splitAsk(block("not json"))).toEqual({ text: block("not json") });
  });

  it("refuses anything too long or the wrong shape", () => {
    expect(readAsk(JSON.stringify({ question: "x".repeat(601), options: ["a"] }))).toBeUndefined();
    expect(readAsk(JSON.stringify({ question: "Q", options: [{ label: 7 }] }))).toBeUndefined();
    expect(readAsk("[]")).toBeUndefined();
    expect(readAsk(JSON.stringify({ question: "Q", options: ["a", "b", "c", "d", "e", "f", "g"] }))?.options).toHaveLength(6);
  });

  it("answers with the picked labels, or the boss's own words", () => {
    const ask = readAsk(good)!;
    expect(answerText(ask, [1], "")).toBe("SQLite");
    expect(answerText(ask, [0, 1], "")).toBe("Postgres, SQLite");
    expect(answerText(ask, [0], "  neither, use Redis ")).toBe("neither, use Redis");
  });
});
