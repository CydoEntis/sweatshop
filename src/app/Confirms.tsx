import { bossName, isBusy, projectLabel } from "../features/projects/floor";
import type { Project } from "../shared/types";
import { Confirm } from "../shared/ui/Dialogs";

const DANGER = "#FF1F3D";
const UNDO = "#FF6B57";

function fireText(p: Project): string {
  if (p.bot) return "They go to the Fired pile in the Break Room and can't chat until you rehire them. Their notes and this chat stay.";
  if (p.team) return "The PM goes to the Fired pile, the team breaks up, and the project goes back to the standard crew with a recap of this chat.";
  return "They write a handover note first. Then they walk out, and a new foreman walks in and gets the note with your next order. Use it when the foreman has lost the plot. To clear out the crew too, use /cleanhouse.";
}

/** "Are you sure?" before firing the foreman, clearing out the whole crew, or scrapping the last shift. */
export function ShiftConfirms({ ask, project, onClose, onFire, onClean, onScrap }: { ask?: string; project?: Project; onClose: () => void; onFire: (projectId: string) => void; onClean: (projectId: string) => void; onScrap: (projectId: string) => void }) {
  if (!project) return null;
  if (ask === "fire" && project.foreman)
    return <Confirm title={`Fire ${bossName(project)}?`} text={fireText(project)} color={DANGER} keep="Keep them" go={project.bot || project.team ? "Fire them" : "Fire & bring in a new foreman"} onClose={onClose} onGo={() => onFire(project.id)} />;
  if (ask === "clean" && project.foreman)
    return (
      <Confirm
        title="Clean house?"
        text={`${bossName(project, true)} and the whole crew get pink slips. The foreman writes a handover note first, so the new foreman starts with what matters.`}
        color={DANGER}
        keep="Not today"
        go="Everybody out"
        onClose={onClose}
        onGo={() => onClean(project.id)}
      />
    );
  if (ask === "scrap")
    return (
      <Confirm
        title="Scrap the last shift?"
        text={`Every file in ${project.folder} goes back to how it was before your last order: changed files are put back and new files are deleted. That includes edits you made yourself since then. The chat stays, marked Scrapped.`}
        color={UNDO}
        keep="Keep the changes"
        go="Scrap it"
        onClose={onClose}
        onGo={() => onScrap(project.id)}
      />
    );
  return null;
}

/** "Close it?" for a project with a chat or work going on. */
export function CloseConfirm({ project, onClose, onGo }: { project: Project; onClose: () => void; onGo: () => void }) {
  return (
    <Confirm
      title={`Close ${projectLabel(project)}?`}
      text={
        isBusy(project)
          ? "The foreman and crew are still working. They stop now, and the chat history goes with the project. Files they changed stay changed."
          : "The chat history goes with it. Files in the folder stay as they are."
      }
      color={UNDO}
      keep="Keep it"
      go="Close it"
      onClose={onClose}
      onGo={onGo}
    />
  );
}
