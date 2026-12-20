import { useRef, type KeyboardEvent, type RefObject } from "react";
import { keyAnger } from "../rage/heat";
import { typingSkillName } from "./order";

const KEY_WINDOW_MS = 3000;
const MAX_KEYS_KEPT = 12;
const TEXT_LEFT = 16;
const TEXT_RIGHT_GAP = 36;
const TEXT_TOP = 24;
const LINE_HEIGHT = 22;
const BOX_FONT = '15px "Inter Variable", Inter, sans-serif';
const FALLBACK_CHAR_WIDTH = 8;

let measurer: CanvasRenderingContext2D | null | undefined;
function textWidth(text: string): number {
  measurer ??= document.createElement("canvas").getContext("2d");
  if (!measurer) return text.length * FALLBACK_CHAR_WIDTH;
  measurer.font = BOX_FONT;
  return measurer.measureText(text).width;
}

/** Roughly where the caret is on screen: the end of the last line, on the box's first two lines. */
function caretSpot(box: DOMRect | undefined, draft: string) {
  if (!box) return { x: 0, y: 0 };
  const lines = draft.split("\n");
  return {
    x: box.left + TEXT_LEFT + Math.min(textWidth(lines.at(-1) ?? ""), box.width - TEXT_RIGHT_GAP),
    y: box.top + TEXT_TOP + Math.min(lines.length - 1, 1) * LINE_HEIGHT,
  };
}

/**
 * Keys typed with Caps Lock on are anger: each scores heat at the caret, and their timing goes
 * with the order. Typed normally, a key is just typing.
 */
export function useRageKeys(area: RefObject<HTMLTextAreaElement | null>, on: { typed: () => void; angry: (points: number, at: { x: number; y: number }) => void }) {
  const keys = useRef<number[]>([]);
  const lastKey = useRef(0);

  const onChar = (e: KeyboardEvent<HTMLTextAreaElement>, draft: string) => {
    if (!e.getModifierState("CapsLock")) return on.typed();
    const now = Date.now();
    const dt = now - lastKey.current;
    lastKey.current = now;
    keys.current = [...keys.current.filter((t) => now - t < KEY_WINDOW_MS), now].slice(-MAX_KEYS_KEPT);
    if (typingSkillName(draft, e.key)) return on.typed();
    const points = keyAnger(e.key, draft, dt);
    if (!points) return on.typed();
    on.angry(points, caretSpot(area.current?.getBoundingClientRect(), draft));
  };

  const reset = () => {
    keys.current = [];
  };

  return { keys, onChar, reset };
}
