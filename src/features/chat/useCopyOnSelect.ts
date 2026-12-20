import { useEffect } from "react";
import { errorText } from "../../shared/api";
import { plural } from "../../shared/format";

/** Where letting go of the mouse never copies: text being typed, buttons, menus, a code block's header. */
const NOT_COPIED = "textarea, input, [contenteditable], button, [role=menu], .md-pre-head";

/**
 * Copy on select, like a terminal: letting go of a drag (or a double click) over chat text copies
 * it. The same selection is only copied once.
 */
export function useCopyOnSelect(on: boolean, showToast: (text: string) => void) {
  useEffect(() => {
    if (!on) return;
    let last = "";
    const onUp = (e: MouseEvent) => {
      if (e.button !== 0) return;
      const target = e.target instanceof Element ? e.target : null;
      if (target?.closest(NOT_COPIED)) return;
      const text = window.getSelection()?.toString() ?? "";
      if (!text.trim() || text === last) return;
      last = text;
      navigator.clipboard.writeText(text).then(
        () => showToast(`Copied ${plural(text.length, "character")}`),
        (err: unknown) => showToast(`Couldn't copy: ${errorText(err)}`),
      );
    };
    const onDown = () => {
      last = "";
    };
    document.addEventListener("mouseup", onUp);
    document.addEventListener("mousedown", onDown);
    return () => {
      document.removeEventListener("mouseup", onUp);
      document.removeEventListener("mousedown", onDown);
    };
  }, [on, showToast]);
}
