import { floorReducer, type FloorAction, type FloorState } from "./floor";

/** Runs `run` soon, at most once; the returned function cancels it. */
export type Later = (run: () => void) => () => void;

/** Next frame, or shortly after if the window is hidden and frames stop. */
export const nextFrame: Later = (run) => {
  const frame = requestAnimationFrame(fire);
  const timer = window.setTimeout(fire, 50);
  let done = false;
  function fire() {
    if (done) return;
    done = true;
    cancelAnimationFrame(frame);
    clearTimeout(timer);
    run();
  }
  return () => {
    done = true;
    cancelAnimationFrame(frame);
    clearTimeout(timer);
  };
};

/** Streamed words arrive many times a frame; nothing else may wait for one. */
const isWords = (a: FloorAction) => a.type === "event" && a.event.type === "text";

/**
 * The floor, kept current as each action lands so readers never see old state, but shown at most once
 * a frame while only words stream in. Any other action shows at once, with the words before it.
 */
export function createFloorStore(floor: { current: FloorState }, show: (state: FloorState) => void, later: Later = nextFrame) {
  let cancel: (() => void) | undefined;
  const flush = () => {
    cancel?.();
    cancel = undefined;
    show(floor.current);
  };
  return {
    dispatch(action: FloorAction) {
      floor.current = floorReducer(floor.current, action);
      if (!isWords(action)) return flush();
      cancel ??= later(flush);
    },
  };
}
