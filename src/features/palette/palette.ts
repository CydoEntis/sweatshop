/** One thing the command palette can do: jump to a project or bot, or run an action. */
export type PaletteItem = {
  id: string;
  group: PaletteGroup;
  label: string;
  /** Shown dimmed after the label, and searched too: a folder, a machine, a current value. */
  hint?: string;
  /** A shortcut that does the same thing, shown at the right. */
  keys?: string;
  run: () => void;
};

export type PaletteGroup = "Projects" | "Bots" | "This chat" | "Actions" | "Look" | "Settings";

/** With nothing typed the palette shows the groups in this order; typing ranks across them. */
export const GROUP_ORDER: PaletteGroup[] = ["This chat", "Projects", "Bots", "Actions", "Look", "Settings"];

/** How well a label matches: its start, then a word's start, then anywhere. Lower is better. */
function rank(label: string, query: string): number {
  if (label.startsWith(query)) return 0;
  if (label.split(/[\s/:·@-]+/).some((word) => word.startsWith(query))) return 1;
  return 2;
}

/**
 * The items to show for what was typed. Every word typed must appear in the label or the hint, in
 * any order; better matches come first, and ties keep their group order.
 */
export function searchPalette(items: PaletteItem[], typed: string): PaletteItem[] {
  const byGroup = [...items].sort((a, b) => GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group));
  const query = typed.trim().toLowerCase();
  if (!query) return byGroup;
  const words = query.split(/\s+/);
  return byGroup
    .map((item) => ({ item, label: item.label.toLowerCase(), text: `${item.label} ${item.hint ?? ""} ${item.group}`.toLowerCase() }))
    .filter(({ text }) => words.every((w) => text.includes(w)))
    .map((m, order) => ({ ...m, order, score: rank(m.label, query) }))
    .sort((a, b) => a.score - b.score || a.order - b.order)
    .map((m) => m.item);
}
