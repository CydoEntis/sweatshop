/** Where the wall cracks and how it breaks: jagged lines out from the middle, and the shards between them. */

export type Point = readonly [number, number];
export type Shard = { points: Point[]; angle: number };

/** Steps along each crack before it runs off past the edge of the window. */
const STEPS = 5;

/**
 * Cracks from the window's middle: `count` lines spread round the circle, each wandering a little
 * as it goes out, the last point far enough out to clear every corner.
 */
export function cracks(
  width: number,
  height: number,
  count: number,
  random: () => number,
): Point[][] {
  const [cx, cy] = [width / 2, height / 2];
  const reach = Math.hypot(width, height);
  const spread = (Math.PI * 2) / count;
  return Array.from({ length: count }, (_, i) => {
    const angle = i * spread + (random() - 0.5) * spread * 0.6;
    const line: Point[] = [[cx, cy]];
    for (let step = 1; step <= STEPS; step++) {
      const r = (reach / 2) * (step / STEPS) * (0.85 + random() * 0.3);
      const a = angle + (random() - 0.5) * 0.35;
      line.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
    }
    line.push([cx + Math.cos(angle) * reach, cy + Math.sin(angle) * reach]);
    return line;
  });
}

/** The pieces between neighbouring cracks, each with the direction it flies off in. */
export function shards(lines: Point[][]): Shard[] {
  return lines.map((line, i) => {
    const next = lines[(i + 1) % lines.length] ?? line;
    const [a, b] = [line.at(-1) ?? line[0], next.at(-1) ?? next[0]];
    const [cx, cy] = line[0] ?? [0, 0];
    const mid: Point = [
      ((a?.[0] ?? 0) + (b?.[0] ?? 0)) / 2,
      ((a?.[1] ?? 0) + (b?.[1] ?? 0)) / 2,
    ];
    return {
      points: [...line, ...[...next].reverse().slice(0, -1)],
      angle: Math.atan2(mid[1] - cy, mid[0] - cx),
    };
  });
}

/** A CSS polygon() for a shard, in pixels. */
export const polygon = (points: readonly Point[]) =>
  `polygon(${points.map(([x, y]) => `${x.toFixed(1)}px ${y.toFixed(1)}px`).join(", ")})`;
