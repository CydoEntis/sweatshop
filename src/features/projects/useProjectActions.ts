import { useCallback, useState, type RefObject } from "react";
import type { Feat } from "../achievements/achievements";
import { recapNote, restartWithRecap } from "../crew/handover";
import { modelName } from "../models/models";
import { useBlip } from "../../shared/useBlip";
import type { Provider, Settings } from "../../shared/types";
import { PROVIDERS } from "../../shared/ui/Icons";
import { bossName, freshProject, isBlankDraft, isBusy, recapOf, runningReply, SCRATCH_NAME, sys } from "./floor";
import type { FloorApi } from "./useFloor";
import { reportError } from "../../shared/problems";

/** How long a new project glows in the sidebar. */
const JUST_IN_MS = 1200;

type Deps = {
  floor: FloorApi;
  settingsRef: RefObject<Settings>;
  feat: (e: Feat) => void;
  stopReply: (replyId: string) => Promise<void>;
  showToast: (text: string) => void;
  /** A project or chat came up: the floor drawer closes. */
  closeFloor: () => void;
  onClosed: (projectId: string) => void;
};

/** Opening, renaming and closing projects, and switching a foreman to another agent. */
export function useProjectActions({ floor, settingsRef, feat, stopReply, showToast, closeFloor, onClosed }: Deps) {
  const { floorRef, dispatch, latest, select, patch, setForeman, say } = floor;
  /** The project whose name is being edited in the sidebar. */
  const [renaming, setRenaming] = useState<string>();
  /** The project waiting on "Close it?". */
  const [closing, setClosing] = useState<string>();
  const [justIn, showJustIn] = useBlip<string | undefined>(undefined);

  /** A new project whose foreman starts as the boss's usual agent. */
  const newProject = useCallback(() => {
    // An untouched draft is already waiting: go to it instead of stacking up empty ones.
    const blank = floorRef.current.projects.find(isBlankDraft);
    if (blank) {
      select(blank.id);
      closeFloor();
      return;
    }
    const p = freshProject(settingsRef.current.agent, settingsRef.current.sandbox);
    dispatch({ type: "add", project: p });
    feat({ type: "project" });
    closeFloor();
    showJustIn(p.id, JUST_IN_MS);
  }, [closeFloor, dispatch, feat, floorRef, select, settingsRef, showJustIn]);

  const startChat = useCallback(() => {
    dispatch({ type: "add", project: { ...freshProject(settingsRef.current.agent, settingsRef.current.sandbox), noProject: true, name: SCRATCH_NAME } });
    closeFloor();
  }, [closeFloor, dispatch, settingsRef]);

  const rename = useCallback(
    (projectId: string, name: string) => {
      setRenaming(undefined);
      if (name) patch(projectId, { name, renamed: true });
    },
    [patch],
  );

  const closeProject = useCallback(
    async (projectId: string) => {
      setClosing(undefined);
      const p = latest(projectId);
      const running = p && runningReply(p);
      if (running) {
        try {
          await stopReply(running.id);
        } catch (e) {
          return reportError("Couldn't stop the foreman, so the project stays open", e);
        }
      }
      onClosed(projectId);
      dispatch({ type: "remove", projectId });
    },
    [dispatch, latest, onClosed, showToast, stopReply],
  );

  /** Asks first when closing would lose a chat or stop work. */
  const askClose = useCallback(
    (projectId: string) => {
      const p = latest(projectId);
      if (p && (isBusy(p) || p.messages.length > 0)) setClosing(projectId);
      else void closeProject(projectId);
    },
    [closeProject, latest],
  );

  /**
   * A model from the foreman's own agent just changes the model. One from the other agent switches
   * the foreman over: the chat stays, and since the new agent can't see the old one's memory, it
   * gets Sweatshop's recap of the chat with the next order.
   */
  const switchAgent = useCallback(
    (projectId: string, provider: Provider, model: string) => {
      const p = latest(projectId);
      if (!p) return;
      if (provider === p.provider || p.fresh || !p.foreman) return patch(projectId, { provider, model });
      if (isBusy(p)) return;
      const recap = recapOf(p.messages);
      patch(projectId, { provider, model });
      setForeman(projectId, restartWithRecap(p.foreman, recap));
      say(projectId, sys(`${bossName(p, true)} switched to ${PROVIDERS[provider].label} · ${modelName({ ...p, provider, model })}.${recapNote(recap)}`));
    },
    [latest, patch, say, setForeman],
  );

  return { renaming, setRenaming, closing, setClosing, justIn, newProject, startChat, rename, closeProject, askClose, switchAgent };
}
