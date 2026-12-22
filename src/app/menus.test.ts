import { describe, expect, it } from "vitest";
import { searchPalette } from "../features/palette/palette";
import { freshProject } from "../features/projects/floor";
import { loadSettings } from "../shared/storage";
import { paletteItems, type PaletteContext } from "./menus";

const act = { shutUp: () => undefined, compact: () => undefined, clear: () => undefined, select: () => undefined, chatWithBot: () => undefined, newProject: () => undefined, openHall: () => undefined, buildBot: () => undefined, openTrophies: () => undefined, patchSettings: () => undefined, openSettings: () => undefined };
const context = (selected?: PaletteContext["selected"]): PaletteContext => ({ selected, chatMenu: [], projects: [], bots: [], settings: loadSettings(), act });

describe("the palette's compact command", () => {
  it("offers 'Compact this chat' for a started chat", () => {
    const chat = { ...freshProject(), fresh: false };
    expect(searchPalette(paletteItems(context(chat)), "compact this chat")[0]?.label).toBe("Compact this chat");
  });
  it("offers nothing before the chat has started", () => {
    expect(searchPalette(paletteItems(context(freshProject())), "compact this chat")).toEqual([]);
  });
});

describe("the palette's clear command", () => {
  it("is offered for a chat that has started, and not for a new one", () => {
    const chat = { ...freshProject(), fresh: false };
    expect(searchPalette(paletteItems(context(chat)), "clear this chat")[0]?.label).toBe("Clear this chat");
    expect(searchPalette(paletteItems(context(freshProject())), "clear this chat")).toEqual([]);
  });
});
