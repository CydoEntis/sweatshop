/** Keyboard shortcuts written as "Mod+Shift+K", where Mod is Ctrl, or Cmd on a Mac. */

export const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

type KeyLike = { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean };

const MODIFIER_KEYS = new Set(["Control", "Meta", "Alt", "Shift", "AltGraph", "CapsLock", "OS"]);

const keyName = (key: string) => (key === " " ? "Space" : key.length === 1 ? key.toUpperCase() : key);

/** The shortcut a key press makes, or undefined while only modifiers are held. */
export function comboOf(e: KeyLike): string | undefined {
  if (MODIFIER_KEYS.has(e.key)) return undefined;
  const mod = isMac ? e.metaKey : e.ctrlKey;
  return [mod && "Mod", e.altKey && "Alt", e.shiftKey && "Shift", keyName(e.key)].filter(Boolean).join("+");
}

export const matches = (e: KeyLike, combo: string) => comboOf(e) === combo;

/** A shortcut as the boss reads it on this OS: "Ctrl+N" or "⌘N". */
export function showCombo(combo: string): string {
  if (isMac) return combo.replace("Mod+", "⌘").replace("Alt+", "⌥").replace("Shift+", "⇧").replace("Escape", "Esc");
  return combo.replace("Mod", "Ctrl").replace("Escape", "Esc");
}

/** Keys a shortcut can't take: they type text, or the system owns them. */
export function usable(combo: string): boolean {
  const plain = !combo.includes("+");
  const typing = plain && combo.length === 1;
  return !typing && !["Enter", "Tab", "Shift+Tab", "Backspace", "Space"].includes(combo);
}
