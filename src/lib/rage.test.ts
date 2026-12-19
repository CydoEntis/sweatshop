import { describe, expect, it } from "vitest";
import { DIRECTNESS, MEGA_COOK, rageify, seededPick } from "./rage";

const pick = seededPick(0);
const plain = {};

describe("rageify", () => {
  it("leaves a calm prompt alone", () => {
    expect(rageify("  fix the build  ", 0, plain, pick)).toBe("fix the build");
  });

  it("never changes the boss's own words", () => {
    const text = "rename src/Lib.rs and run `cargo test --all`";
    for (const level of [0, 1, 2, 3] as const) {
      expect(rageify(text, level, plain, pick)).toContain(text);
    }
  });

  it("adds the directness rule from stern upwards", () => {
    expect(rageify("x", 0, plain, pick)).not.toContain(DIRECTNESS);
    expect(rageify("x", 1, plain, pick)).toBe(`x\n\n${DIRECTNESS}`);
  });

  it("shouts two lines at livid and three at unhinged", () => {
    const shouted = (sent: string) => sent.split("\n\n").filter((p) => p !== "x" && p !== DIRECTNESS).length;
    expect(shouted(rageify("x", 2, plain, pick))).toBe(2);
    expect(shouted(rageify("x", 3, plain, pick))).toBe(3);
  });

  it("shouts at livid and above", () => {
    const sent = rageify("x", 3, plain, pick);
    const [opener] = sent.split("\n\n");
    expect(opener).toBe(opener?.toUpperCase());
  });

  it("orders a swarm with the count", () => {
    expect(rageify("x", 0, { ...plain, swarm: 8 }, pick)).toContain("8 subagents");
  });

  it("does not order a swarm of one", () => {
    expect(rageify("x", 0, { swarm: 1 }, pick)).toBe("x");
  });

  it("adds mega cook when asked", () => {
    expect(rageify("x", 0, { ...plain, megaCook: true }, pick)).toContain(MEGA_COOK);
  });

  it("is stable for a seed", () => {
    expect(rageify("x", 2, plain, seededPick(7))).toBe(rageify("x", 2, plain, seededPick(7)));
  });
});
