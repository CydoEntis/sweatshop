import { useCallback } from "react";
import { CLEARED_NOTE, clearRefusal, compactPrompt } from "../features/context/context";
import { recapNote, restartWithRecap, startOver } from "../features/crew/handover";
import { bossName, findReply, isBusy, recapOf, sys } from "../features/projects/floor";
import type { FloorApi } from "../features/projects/useFloor";
import type { Project, Reply } from "../shared/types";
import { newReply } from "./order";

type Deps = {
  floor: FloorApi;
  runOrder: (projectId: string, reply: Reply, folder: string, prompt: string, images: string[]) => Promise<string>;
  showToast: (text: string) => void;
};

/** Claude Code can compact a session it can resume; anything else starts over from Sweatshop's recap. */
const canCompactInPlace = (p: Project) => p.provider === "claude" && Boolean(p.foreman?.sessionId) && !p.team;

/** Making a long chat shorter: the agent's own compaction, or a fresh session that gets a recap. */
export function useCompact({ floor, runOrder, showToast }: Deps) {
  const { latest, say, setForeman } = floor;

  /** A new session for the same foreman; the next order carries Sweatshop's recap of the chat. */
  const freshStart = useCallback(
    (projectId: string, why?: string) => {
      const p = latest(projectId);
      if (!p?.foreman || p.fresh) return;
      if (isBusy(p)) return showToast("Wait for the foreman to finish first.");
      const recap = recapOf(p.messages);
      setForeman(projectId, restartWithRecap(p.foreman, recap));
      say(projectId, sys(`${why ?? `${bossName(p, true)} started a fresh session.`}${recapNote(recap)}`));
    },
    [latest, say, setForeman, showToast],
  );

  const compact = useCallback(
    (projectId: string, focus = "") => {
      const p = latest(projectId);
      if (!p?.foreman || p.fresh) return showToast("Nothing to compact yet.");
      if (isBusy(p)) return showToast("Wait for the foreman to finish, then compact.");
      if (!canCompactInPlace(p)) {
        const own = p.provider === "claude" ? "This chat has no session to compact yet" : "Codex can't compact a session from here";
        return freshStart(projectId, `${own}, so ${bossName(p, true)} started a fresh session instead.`);
      }
      const reply: Reply = { ...newReply(p.foreman.badge, 0, p, "Compacting"), compact: true };
      say(projectId, reply);
      void runOrder(projectId, reply, p.folder, compactPrompt(focus), []).then(() => {
        const done = findReply(latest(projectId), reply.id);
        if (!done || done.compacted || done.cut || done.error) return;
        freshStart(projectId, "Claude Code didn't compact this session from here, so Sweatshop started a fresh one instead.");
      });
    },
    [freshStart, latest, runOrder, say, showToast],
  );

  /** Ends the session with no recap; the chat above stays, and the next order starts clean. */
  const clear = useCallback(
    (projectId: string) => {
      const p = latest(projectId);
      const refusal = clearRefusal({ fresh: !p || p.fresh, busy: Boolean(p && isBusy(p)), hasSession: Boolean(p?.foreman?.sessionId) });
      if (refusal || !p?.foreman) return showToast(refusal ?? "Nothing to clear yet.");
      setForeman(projectId, startOver(p.foreman));
      say(projectId, sys(CLEARED_NOTE));
    },
    [latest, say, setForeman, showToast],
  );

  return { compact, freshStart, clear };
}
