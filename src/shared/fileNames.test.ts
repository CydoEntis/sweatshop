import { readdirSync } from "node:fs";
import { join, parse } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = join(__dirname, "..");
const CODE = /\.(ts|tsx)$/;

/** Windows and macOS don't tell `Markdown.tsx` from `markdown.ts` when an import leaves the extension off. */
function clashes(dir: string): string[] {
  const entries = readdirSync(dir, { withFileTypes: true });
  const byName = new Map<string, string[]>();
  for (const e of entries) {
    if (e.isDirectory()) continue;
    if (!CODE.test(e.name) || e.name.includes(".test.") || e.name.includes(".worker.")) continue;
    const stem = parse(e.name).name;
    byName.set(stem.toLowerCase(), [...(byName.get(stem.toLowerCase()) ?? []), e.name]);
  }
  const here = [...byName.values()].filter((names) => names.length > 1).map((names) => join(dir, names.join(" & ")));
  return [...here, ...entries.filter((e) => e.isDirectory()).flatMap((e) => clashes(join(dir, e.name)))];
}

describe("source file names", () => {
  it("never differ only by case, so imports find the same file on every system", () => {
    expect(clashes(SRC)).toEqual([]);
  });
});
