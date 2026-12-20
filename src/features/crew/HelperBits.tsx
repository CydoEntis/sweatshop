import { department } from "../composer/skills";
import type { Helper } from "../../shared/types";
import { HelperAvatar } from "./Avatars";
import { helperTag } from "./names";

/** A helper's face and name tag, the first two cells of a helper's row. */
export function HelperFace({ h, rage }: { h: Helper; rage: string }) {
  return (
    <>
      <span className="ico">
        <HelperAvatar badge={h.badge} status={h.status} rage={rage} look={h.look} />
      </span>
      <span className="dim ellipsis">{helperTag(h.badge)}</span>
    </>
  );
}

/** What goes after a helper's task: its department, when the floor shows them, and a promotion. */
export function TaskTags({ h, depts }: { h: Helper; depts: boolean }) {
  return (
    <>
      {depts && <span className="dept">{department(h.task)}</span>}
      {h.status === "promoted" && <span className="crown">Employee of the month</span>}
    </>
  );
}
