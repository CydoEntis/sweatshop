import { useCallback, useState, type RefObject } from "react";
import type { Feat } from "../achievements/achievements";
import { recapOf, newId } from "../projects/floor";
import { errorText, remoteOf, runForeman, stopJob } from "../../shared/api";
import type { Project, Settings } from "../../shared/types";
import type { Btw } from "./Composer";

const sideQuestion = (recap: string, question: string) =>
  `${recap ? `${recap}\n\n---\n\n` : ""}A quick side question from the boss. Answer it briefly from what you already know. Don't start any work, and don't mention this note.\n\n${question}`;

type Deps = {
  latest: (projectId: string) => Project | undefined;
  settingsRef: RefObject<Settings>;
  feat: (e: Feat) => void;
  showToast: (text: string) => void;
};

/** Side questions (/btw), one per project: a no-tools copy of the foreman's session answers; the chat never sees it. */
export function useBtw({ latest, settingsRef, feat, showToast }: Deps) {
  const [btws, setBtws] = useState<Record<string, Btw>>({});

  /** Changes a project's side question, unless a newer one has replaced it. */
  const patchBtw = useCallback(
    (projectId: string, id: string, change: (b: Btw) => Btw) =>
      setBtws((all) => {
        const b = all[projectId];
        return b && b.id === id ? { ...all, [projectId]: change(b) } : all;
      }),
    [],
  );

  const askBtw = useCallback(
    async (projectId: string, question: string) => {
      const p = latest(projectId);
      if (!p?.foreman || p.fresh || !p.folder) return showToast("Send your first order, then /btw can ask about it.");
      const old = btws[projectId];
      if (old && !old.done) await stopJob(old.id).catch(() => false);
      const id = newId("btw");
      setBtws((all) => ({ ...all, [projectId]: { id, question, answer: "", done: false } }));
      feat({ type: "btw" });
      // Without a session yet (a Codex thread starts with the first order), the chat itself is the context.
      const recap = p.foreman.sessionId ? "" : recapOf(p.messages);
      await runForeman(
        p.provider,
        {
          jobId: id,
          folder: p.folder,
          prompt: sideQuestion(recap, question),
          sessionId: p.foreman.sessionId,
          model: p.model || undefined,
          effort: p.effort,
          permissionMode: settingsRef.current.permissionMode,
          images: [],
          machine: remoteOf(p.machine),
          side: true,
        },
        (event) => {
          if (event.type === "text") patchBtw(projectId, id, (b) => ({ ...b, answer: b.answer + event.text }));
          else if (event.type === "paragraph") patchBtw(projectId, id, (b) => (b.answer && !b.answer.endsWith("\n\n") ? { ...b, answer: `${b.answer}\n\n` } : b));
          else if (event.type === "error") patchBtw(projectId, id, (b) => ({ ...b, error: b.error ? `${b.error}\n${event.message}` : event.message }));
        },
      ).catch((e: unknown) => patchBtw(projectId, id, (b) => ({ ...b, error: errorText(e) })));
      patchBtw(projectId, id, (b) => ({ ...b, done: true }));
    },
    [btws, feat, latest, patchBtw, settingsRef, showToast],
  );

  const closeBtw = useCallback(
    (projectId: string) => {
      const b = btws[projectId];
      if (b && !b.done) void stopJob(b.id).catch(() => false);
      setBtws(({ [projectId]: _gone, ...rest }) => rest);
    },
    [btws],
  );

  return { btws, askBtw, closeBtw };
}
