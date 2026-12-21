import { useEffect, useRef, useState, type RefObject } from "react";
import type { Project } from "../../shared/types";
import { useLatest } from "../../shared/useLatest";
import { withQuote } from "./order";

/**
 * The box's words. Unsent words stay with the project while the app is open: kept when the box loses focus and when the
 * boss switches away, and forgotten once sent so they don't come back next time the box opens.
 */
export function useDraft(
  project: Project,
  onPatch: (patch: Partial<Project>) => void,
) {
  const [draft, setDraft] = useState(project.draft ?? "");
  const saved = useRef(project.draft ?? "");
  const latest = useLatest(draft);
  const patch = useLatest(onPatch);

  const keep = () => {
    if (latest.current === saved.current) return;
    saved.current = latest.current;
    patch.current({ draft: latest.current || undefined });
  };
  const keepOnUnmount = useLatest(keep);
  useEffect(() => () => keepOnUnmount.current(), [keepOnUnmount]);

  const forget = () => {
    setDraft("");
    saved.current = "";
    patch.current({ draft: undefined });
  };

  return { draft, setDraft, keep, forget };
}

/** Words from the chat: a quote goes on the end, an order to edit takes the box's place. */
export type Insert = { n: number; text: string; mode: "quote" | "edit" };

/** Puts each new insert into the box once, with the caret at the end of it. */
export function useInsert(
  insert: Insert | undefined,
  setDraft: (change: (draft: string) => string) => void,
  area: RefObject<HTMLTextAreaElement | null>,
) {
  const last = useRef(insert?.n ?? 0);
  useEffect(() => {
    if (!insert || insert.n === last.current) return;
    last.current = insert.n;
    setDraft((d) =>
      insert.mode === "edit" ? insert.text : withQuote(d, insert.text),
    );
    requestAnimationFrame(() => {
      const el = area.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
      el.scrollTop = el.scrollHeight;
    });
  }, [insert, setDraft, area]);
}
