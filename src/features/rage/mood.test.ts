import { describe, expect, it } from "vitest";
import { freshProject } from "../projects/floor";
import { moodOf } from "./mood";

describe("moodOf", () => {
  it("waits for a foreman", () => {
    expect(moodOf(undefined, 0, 0, false)).toEqual({ mood: "", moodShort: "foreman on the way" });
    expect(moodOf({ ...freshProject(), foreman: undefined }, 0, 0, false)).toEqual({ mood: "", moodShort: "foreman on the way" });
  });

  it("reads the level's mood, without its leading 'is'", () => {
    const { mood, moodShort } = moodOf(freshProject(), 0, 0, false);
    expect(moodShort).toBe("chilling");
    expect(mood.endsWith(" is chilling")).toBe(true);
  });

  it("puts a warned foreman on the job hunt, and loses them past boiling", () => {
    expect(moodOf({ ...freshProject(), warned: true }, 1, 30, false).moodShort).toBe("updating their resume");
    const gone = moodOf({ ...freshProject(), warned: true }, 3, 96, false);
    expect(gone.moodShort).toBe("has left their body");
    expect(gone.mood.endsWith(" has left their body")).toBe(true);
    expect(moodOf(freshProject(), 3, 10, true).moodShort).toBe("has left their body");
  });
});
