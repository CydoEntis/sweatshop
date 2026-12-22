import { describe, expect, it } from "vitest";
import { searchPalette, type PaletteItem } from "./palette";

const item = (label: string, group: PaletteItem["group"], hint?: string): PaletteItem => ({ id: label, label, group, hint, run: () => undefined });
const items = [
  item("Settings: Machines", "Settings"),
  item("New project", "Actions"),
  item("roads", "Sessions", "roblox-extraction · pi"),
  item("Theme: Rusty", "Look"),
  item("Rename", "This chat"),
  item("Grumpy Gus", "Bots"),
];
const labels = (typed: string) => searchPalette(items, typed).map((i) => i.label);

describe("the command palette", () => {
  it("lists everything by group when nothing is typed", () => {
    expect(labels("")).toEqual(["Rename", "roads", "Grumpy Gus", "New project", "Theme: Rusty", "Settings: Machines"]);
  });

  it("puts a label that starts with the words first", () => {
    expect(labels("r")).toEqual(["Rename", "roads", "Theme: Rusty", "Grumpy Gus", "New project"]);
  });

  it("matches every word, in any order, in the label or the hint", () => {
    expect(labels("pi roads")).toEqual(["roads"]);
    expect(labels("rusty theme")).toEqual(["Theme: Rusty"]);
    expect(labels("bots gus")).toEqual(["Grumpy Gus"]);
    expect(labels("nothing like this")).toEqual([]);
  });
});
