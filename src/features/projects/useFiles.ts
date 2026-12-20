import { save as saveDialog } from "@tauri-apps/plugin-dialog";
import { useCallback } from "react";
import { downloadFile, remoteOf, sendFiles } from "../../shared/api";
import { folderName, plural } from "../../shared/format";
import type { Project } from "../../shared/types";
import { reportError } from "../../shared/problems";

type Deps = { latest: (projectId: string) => Project | undefined; showToast: (text: string) => void };

/** Files in and out of a project's folder, wherever it lives. */
export function useFiles({ latest, showToast }: Deps) {
  /** Puts files from this computer in the project folder and returns a line telling the foreman. */
  const dropFiles = useCallback(
    async (projectId: string, paths: string[]): Promise<string | undefined> => {
      const p = latest(projectId);
      if (!p || p.noProject || !p.root) {
        showToast("Pick a project first, then drop files into it.");
        return undefined;
      }
      try {
        const sent = await sendFiles(paths, p.folder || p.root, remoteOf(p.machine));
        const where = p.machine ? `the project folder on ${p.machine.name}` : "the project folder";
        showToast(`Copied ${plural(sent.length, "file")} into ${where}.`);
        return `I put ${sent.length === 1 ? "this file" : "these files"} in the project folder: ${sent.map((f) => f.name).join(", ")}.`;
      } catch (e) {
        reportError("Couldn't copy the files in", e);
        return undefined;
      }
    },
    [latest, showToast],
  );

  const download = useCallback(
    async (projectId: string, top: string, path: string) => {
      const p = latest(projectId);
      if (!p) return;
      const name = folderName(path);
      try {
        const to = await saveDialog({ title: `Save ${name} on this computer`, defaultPath: name });
        if (!to) return;
        await downloadFile(top, path, to, remoteOf(p.machine));
        showToast(`Saved ${name} to ${to}`);
      } catch (e) {
        reportError(`Couldn't download ${name}`, e);
      }
    },
    [latest, showToast],
  );

  return { dropFiles, download };
}
