import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { homeDir } from "@tauri-apps/api/path";
import { useCallback, useEffect, useState } from "react";
import { gitClone, gitInfo, remoteOf } from "../../shared/api";
import { folderName, parentFolder } from "../../shared/format";
import { loadCloneInto, loadRecent, rememberFolder, rememberFolderOn, saveCloneInto } from "../../shared/storage";
import type { Machine } from "../../shared/types";
import { SCRATCH_NAME } from "./floor";
import type { FloorApi } from "./useFloor";
import { reportError } from "../../shared/problems";

/** Beside the boss's latest project, when there is one. */
function besideLatest(): string {
  const latest = loadRecent()[0];
  return latest ? parentFolder(latest) : "";
}

/** Picking, cloning and remembering the folders projects run in. */
export function useFolders({ floor: { latest, patch }, showToast }: { floor: FloorApi; showToast: (text: string) => void }) {
  const [recent, setRecent] = useState<string[]>(loadRecent);
  /** Where new clones go: the boss's pick, else beside their latest project, else their home folder. */
  const [cloneInto, setCloneInto] = useState(() => loadCloneInto() ?? besideLatest());
  /** Projects with a clone running, and what is being cloned. */
  const [cloning, setCloning] = useState<Record<string, string>>({});

  useEffect(() => {
    if (cloneInto) return;
    homeDir().then(setCloneInto, (e: unknown) => reportError("Couldn't find your home folder", e));
  }, [cloneInto, showToast]);

  const pickFolder = useCallback(
    async (projectId: string, path: string, machine?: Machine) => {
      try {
        const info = await gitInfo(path, remoteOf(machine));
        patch(projectId, {
          root: path,
          folder: path,
          machine,
          ...(latest(projectId)?.renamed ? {} : { name: folderName(path) }),
          noProject: false,
          isRepo: info.isRepo,
          currentBranch: info.branch ?? undefined,
          branches: info.branches,
          branch: { mode: "stay", branch: "", pull: false, worktree: false },
        });
        if (machine) rememberFolderOn(machine.id, path);
        else {
          rememberFolder(path);
          setRecent(loadRecent());
        }
      } catch (e) {
        reportError("Couldn't open that folder", e);
      }
    },
    [latest, patch, showToast],
  );

  const browse = useCallback(
    async (projectId: string) => {
      try {
        const folder = await openDialog({ directory: true, title: "Which project does the foreman run?" });
        if (typeof folder === "string") await pickFolder(projectId, folder);
      } catch (e) {
        reportError("Couldn't open the folder picker", e);
      }
    },
    [pickFolder, showToast],
  );

  const pickCloneInto = useCallback(async () => {
    try {
      const folder = await openDialog({ directory: true, title: "Where should new clones go?", defaultPath: cloneInto || undefined });
      if (typeof folder !== "string") return;
      saveCloneInto(folder);
      setCloneInto(folder);
    } catch (e) {
      reportError("Couldn't open the folder picker", e);
    }
  }, [cloneInto, showToast]);

  /** Clones into `into` on another machine, or into the clone folder on this one. */
  const cloneRepo = useCallback(
    async (projectId: string, source: string, machine?: Machine, into?: string) => {
      const parent = machine ? into : cloneInto;
      if (!parent) return showToast("Pick where clones go first.");
      setCloning((c) => ({ ...c, [projectId]: source }));
      try {
        const cloned = await gitClone(source, parent, remoteOf(machine));
        if (cloned.already) showToast(`${cloned.path} was already cloned, so it opened as it is.`);
        if (latest(projectId)) await pickFolder(projectId, cloned.path, machine);
      } catch (e) {
        reportError("Couldn't clone", e);
      } finally {
        setCloning(({ [projectId]: _, ...rest }) => rest);
      }
    },
    [cloneInto, latest, pickFolder, showToast],
  );

  /** The project runs with no folder: just a chat. */
  const noProject = useCallback(
    (projectId: string) =>
      patch(projectId, { noProject: true, root: "", machine: undefined, ...(latest(projectId)?.renamed ? {} : { name: SCRATCH_NAME }), isRepo: false, branches: [], currentBranch: undefined }),
    [latest, patch],
  );

  return { recent, cloneInto, cloning, pickFolder, browse, pickCloneInto, cloneRepo, noProject };
}
