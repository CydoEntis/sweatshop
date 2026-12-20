import { cool } from "./heat";

/**
 * Every project's gauge one tick on. Only the open project counts as being typed in, so the
 * others cool while the boss types. Nothing when no gauge moved.
 */
export function coolAll(heats: Readonly<Record<string, number>>, typingIn: string | undefined, lastTypedAt: number, now: number): Record<string, number> | undefined {
  let changed = false;
  const cooled: Record<string, number> = {};
  for (const [id, value] of Object.entries(heats)) {
    cooled[id] = cool(value, now, id === typingIn ? lastTypedAt : 0);
    changed ||= cooled[id] !== value;
  }
  return changed ? cooled : undefined;
}
