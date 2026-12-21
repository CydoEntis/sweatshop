/** Words for a working foreman, so a long job reads as alive and not stuck. One changes every few seconds. */
export const LIVE_WORDS = [
  "Welding",
  "Riveting",
  "Hammering",
  "Grinding",
  "Stitching",
  "Sanding",
  "Tightening bolts",
  "Oiling the gears",
  "Sorting parts",
  "Cranking the press",
  "Stamping",
  "Soldering",
  "Measuring twice",
  "Chewing on it",
  "Sweating over it",
  "Working the line",
  "Hauling crates",
  "Checking the blueprints",
  "Tuning the machine",
  "Clocking overtime",
  "Pulling levers",
  "Greasing the belts",
  "Stacking pallets",
  "Cutting it close",
];

/** How long each word stays. */
export const WORD_MS = 6000;

/** The word for this moment: the same job always walks the list in the same order, and no neighbours repeat. */
export function liveWord(seed: number, elapsedMs: number): string {
  const n = LIVE_WORDS.length;
  const step = Math.floor(Math.max(0, elapsedMs) / WORD_MS);
  // 7 shares no factor with 24, so the stride visits every word before it repeats.
  return LIVE_WORDS[(Math.abs(Math.floor(seed)) + step * 7) % n] ?? "Working";
}

/** A running clock: 42s, 12m 04s, 1h 05m. */
export function clock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  if (total < 60) return `${total}s`;
  const minutes = Math.floor(total / 60);
  if (total < 3600) return `${minutes}m ${String(total % 60).padStart(2, "0")}s`;
  return `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, "0")}m`;
}
