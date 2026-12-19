import { describe, expect, it } from "vitest";
import { DIRECTNESS, MEGA_COOK, rageify, seededPick } from "./rage";

const pick = seededPick(0);
const claude = { provider: "claude" as const };

describe("rageify", () => {
  it("leaves a calm prompt alone", () => {
    expect(rageify("  fix the build  ", 0, claude, pick)).toBe("fix the build");
  });

  it("never changes the boss's own words", () => {
    const text = "rename src/Lib.rs and run `cargo test --all`";
    for (const level of [0, 1, 2, 3] as const) {
      expect(rageify(text, level, claude, pick)).toContain(text);
    }
  });

  it("adds the directness rule from stern upwards", () => {
    expect(rageify("x", 0, claude, pick)).not.toContain(DIRECTNESS);
    expect(rageify("x", 1, claude, pick)).toContain(DIRECTNESS);
  });

  it("shouts at livid and above", () => {
    const sent = rageify("x", 3, claude, pick);
    const [opener] = sent.split("\n\n");
    expect(opener).toBe(opener?.toUpperCase());
  });

  it("orders a Claude Code swarm with the count", () => {
    expect(rageify("x", 0, { ...claude, swarm: 8 }, pick)).toContain("8 subagents");
  });

  it("does not order a swarm in a ChatGPT prompt", () => {
    expect(rageify("x", 0, { provider: "chatgpt", swarm: 8 }, pick)).toBe("x");
  });

  it("adds mega cook when asked", () => {
    expect(rageify("x", 0, { ...claude, megaCook: true }, pick)).toContain(MEGA_COOK);
  });

  it("is stable for a seed", () => {
    expect(rageify("x", 2, claude, seededPick(7))).toBe(rageify("x", 2, claude, seededPick(7)));
  });
});
