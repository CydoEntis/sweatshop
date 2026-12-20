import { showCombo } from "../../shared/keys";
import type { Project } from "../../shared/types";
import { Hint } from "../onboarding/Hint";

/** The one-time hints about the message box and the crew; at most one shows at a time. */
export function Tips(props: { project: Project; busy: boolean; focused: boolean; crewHired: boolean; shutUpKey: string; voice: boolean }) {
  const ordered = props.project.messages.some((m) => m.kind === "reply" && m.done);
  return (
    <>
      <Hint id="rage" ready={props.focused && !props.busy}>
        <kbd>Caps Lock</kbd> and <kbd>!!!</kbd> heat up the floor{props.voice ? ", and so does yelling into the mic" : ""}. Angrier orders score more.
      </Hint>
      <Hint id="shutUp" ready={props.busy}>
        <kbd>{showCombo(props.shutUpKey)}</kbd> or the stop button shuts everyone up, right now.
      </Hint>
      <Hint id="crew" ready={props.crewHired}>
        That's the crew the foreman hired. Click a helper to see what it did, or to pink-slip it.
      </Hint>
      <Hint id="skills" ready={ordered && !props.busy}>
        Type <kbd>/</kbd> for your agent's skills. <kbd>/btw</kbd> asks the foreman something on the side, even mid-order.
      </Hint>
    </>
  );
}
