import { describe, expect, it } from "vitest";
import { cracks, polygon, shards } from "./splashShape";

const fixed = () => 0.5;

describe("the splash's broken wall", () => {
  it("cracks from the middle to past every corner", () => {
    const lines = cracks(800, 600, 6, fixed);
    expect(lines).toHaveLength(6);
    for (const line of lines) {
      expect(line[0]).toEqual([400, 300]);
      const [x, y] = line.at(-1)!;
      expect(Math.hypot(x - 400, y - 300)).toBeGreaterThanOrEqual(
        Math.hypot(400, 300),
      );
    }
  });

  it("breaks into one shard between each pair of cracks, flying outwards", () => {
    const lines = cracks(800, 600, 4, fixed);
    const pieces = shards(lines);
    expect(pieces).toHaveLength(4);
    expect(pieces[0]!.points[0]).toEqual([400, 300]);
    const angles = pieces.map((p) => Math.round((p.angle * 180) / Math.PI));
    expect(new Set(angles).size).toBe(4);
  });

  it("draws a shard as a pixel polygon", () => {
    expect(
      polygon([
        [0, 0],
        [10, 5.25],
      ]),
    ).toBe("polygon(0.0px 0.0px, 10.0px 5.3px)");
  });
});
