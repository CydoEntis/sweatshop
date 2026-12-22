import { describe, expect, it } from "vitest";
import { bars, heardSpeech, joinPieces, PIECE_MAX_S, PIECE_MIN_S, pieceEnd } from "./live";

/** 10 slices a second keeps the numbers readable. */
const PER_S = 10;
const talk = (s: number) => Array<number>(s * PER_S).fill(0.1);
const hush = (s: number) => Array<number>(Math.round(s * PER_S)).fill(0);

describe("cutting speech into pieces", () => {
  it("keeps growing a piece before its minimum, pause or not", () => {
    expect(pieceEnd([...talk(5), ...hush(1), ...talk(4)], 0, PER_S)).toBeUndefined();
  });

  it("cuts in the middle of the first pause after the minimum", () => {
    const levels = [...talk(PIECE_MIN_S + 1), ...hush(0.5), ...talk(3)];
    const end = pieceEnd(levels, 0, PER_S)!;
    expect(end).toBeGreaterThan((PIECE_MIN_S + 1) * PER_S);
    expect(end).toBeLessThan((PIECE_MIN_S + 1.5) * PER_S);
  });

  it("cuts at the maximum when the boss never pauses, and waits until then", () => {
    expect(pieceEnd(talk(PIECE_MAX_S - 1), 0, PER_S)).toBeUndefined();
    expect(pieceEnd(talk(PIECE_MAX_S + 3), 0, PER_S)).toBe(PIECE_MAX_S * PER_S);
  });

  it("counts from where the piece starts", () => {
    const levels = [...talk(PIECE_MAX_S), ...talk(PIECE_MIN_S + 1), ...hush(1)];
    expect(pieceEnd(levels, PIECE_MAX_S * PER_S, PER_S)).toBeGreaterThan((PIECE_MAX_S + PIECE_MIN_S) * PER_S);
  });
});

describe("the words and the meter", () => {
  it("joins pieces with single spaces, skipping empty ones", () => {
    expect(joinPieces([" fix the build ", "", "now"])).toBe("fix the build now");
  });

  it("tells silence from speech", () => {
    expect(heardSpeech([0, 0.001, 0], 0, 3)).toBe(false);
    expect(heardSpeech([0, 0.3, 0], 0, 3)).toBe(true);
    expect(heardSpeech([0.3, 0, 0], 1, 3)).toBe(false);
  });

  it("draws the newest levels last, each bar its loudest slice, padded before the start", () => {
    expect(bars([0.1, 0.5, 0.2, 0.3], 3, 2)).toEqual([0, 0.5, 0.3]);
    expect(bars([], 2, 3)).toEqual([0, 0]);
  });
});
