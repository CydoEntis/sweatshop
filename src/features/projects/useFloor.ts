import { useCallback, useEffect, useRef, useState } from "react";
import { loadFloor, saveFloor } from "../../shared/storage";
import type { Foreman, Message, Project, WorkEvent } from "../../shared/types";
import { isBusy, restore, type FloorAction, type FloorState } from "./floor";
import { createFloorStore } from "./floorStore";

/** Streaming updates arrive many times a second; saving waits for a quiet moment. */
const SAVE_DELAY_MS = 600;
/** While something runs, saving every chat costs a stutter, so it happens less often. */
const BUSY_SAVE_DELAY_MS = 2000;

/** The projects on the floor and the open one, saved as they change. */
export function useFloor() {
  const [floor, show] = useState<FloorState>(() => restore(loadFloor()));
  // The ref is the floor as it is this instant; `floor` is what was last drawn, at most a frame behind while words stream.
  const floorRef = useRef<FloorState>(floor);
  const store = useRef<ReturnType<typeof createFloorStore>>(undefined);
  store.current ??= createFloorStore(floorRef, show);
  const dispatch = useCallback((action: FloorAction) => store.current?.dispatch(action), []);

  // Saved at most once per delay but never put off: while an order streams, the floor changes
  // constantly, and a window closed mid-order must have saved it so it can follow the order again.
  const saveTimer = useRef<number>(undefined);
  useEffect(() => {
    if (saveTimer.current !== undefined) return;
    saveTimer.current = window.setTimeout(() => {
      saveTimer.current = undefined;
      saveFloor(floorRef.current);
    }, floor.projects.some(isBusy) ? BUSY_SAVE_DELAY_MS : SAVE_DELAY_MS);
  }, [floor]);
  useEffect(() => {
    const now = () => saveFloor(floorRef.current, true);
    window.addEventListener("pagehide", now);
    return () => window.removeEventListener("pagehide", now);
  }, []);

  /** The project as it is now, not as it was when a callback was made. */
  const latest = useCallback((id: string) => floorRef.current.projects.find((p) => p.id === id), []);
  const selectedNow = useCallback(() => {
    const id = floorRef.current.selectedId;
    return id === undefined ? undefined : latest(id);
  }, [latest]);
  const select = useCallback((projectId?: string) => dispatch({ type: "select", projectId }), []);
  const patch = useCallback((projectId: string, change: Partial<Project>) => dispatch({ type: "patch", projectId, patch: change }), []);
  const setForeman = useCallback((projectId: string, foreman: Foreman | undefined) => dispatch({ type: "foreman", projectId, foreman }), []);
  const say = useCallback((projectId: string, message: Message) => dispatch({ type: "say", projectId, message }), []);
  /** `at` is when the background service recorded the event, for one read back from its record. */
  const emit = useCallback(
    (projectId: string, replyId: string, event: WorkEvent, at?: number) => dispatch({ type: "event", projectId, replyId, event, now: at ?? Date.now(), logged: at !== undefined }),
    [],
  );

  return {
    floor,
    dispatch,
    floorRef,
    selected: floor.projects.find((p) => p.id === floor.selectedId),
    latest,
    selectedNow,
    select,
    patch,
    setForeman,
    say,
    emit,
  };
}

export type FloorApi = ReturnType<typeof useFloor>;
