import { useCallback, useState } from "react";
import { currentShift } from "../crew/crew";
import type { CrewActions } from "../crew/useCrewActions";
import { bossName, card, isBusy, lastOrder } from "../projects/floor";
import type { FloorApi } from "../projects/useFloor";
import { MAX_SWARM } from "../rage/rage";
import type { RageFx } from "../rage/useRageFx";
import type { Sound } from "../../shared/sound";
import { SKILLS, type SkillId } from "./skills";

/** How long the crew list shows each helper's status report. */
const REPORT_MS = 5000;
const WARNING_COLOR = "#FF9F1C";

const costOf = (id: SkillId) => SKILLS.find((s) => s.id === id)?.cost ?? 0;

type Deps = {
  floor: FloorApi;
  crew: CrewActions;
  fx: RageFx;
  sfx: (sound: Sound) => void;
  addHeat: (projectId: string, amount: number) => void;
  showToast: (text: string) => void;
  /** The skills that ask "are you sure?" first. */
  confirm: (what: "scrap" | "clean") => void;
};

/** Sweatshop's own skills from the message box (/report, /review, /warning…) and the mods' heat. */
export function useSkillPicks({ floor, crew, fx, sfx, addHeat, showToast, confirm }: Deps) {
  const { latest, patch, say } = floor;
  const selectedId = floor.selected?.id;
  const { busyFiring, shutUp, review } = crew;
  const { shoutWord, bannerWord, quakeBox } = fx;
  /** When each project's status report ends. */
  const [reportUntil, setReportUntil] = useState<Record<string, number>>({});

  const pickSkill = useCallback(
    (id: SkillId) => {
      const p = selectedId === undefined ? undefined : latest(selectedId);
      if (!p || p.fresh) return showToast("Send your first order, then the skills open up.");
      if (id === "shutup") return void shutUp(p.id);
      const cost = costOf(id);
      switch (id) {
        case "report":
          if (!currentShift(p)?.crew.some((h) => h.status !== "slipped")) return showToast("Nobody on the floor to report.");
          addHeat(p.id, cost);
          setReportUntil((r) => ({ ...r, [p.id]: Date.now() + REPORT_MS }));
          say(p.id, card("/report", "You asked for a status report. Each employee's answer is in the crew list.", "#F5C542"));
          return sfx("ding");
        case "review":
          addHeat(p.id, cost);
          return review(p.id);
        case "warning":
          if (p.warned) return showToast(`${bossName(p, true)} is already on a last warning.`);
          addHeat(p.id, cost);
          patch(p.id, { warned: true });
          say(p.id, card("/warning", `You warned ${bossName(p)}. If anything fails in the next shift, they get fired automatically.`, WARNING_COLOR));
          shoutWord("LAST WARNING", WARNING_COLOR);
          return quakeBox(2);
        case "departments": {
          const on = !p.depts;
          addHeat(p.id, cost);
          patch(p.id, { depts: on });
          return say(p.id, card("/departments", on ? "Employees are now grouped into teams, guessed from their tasks and shown next to each name." : "Teams removed. Everyone is back in one list.", "#B9A3F5"));
        }
        case "scrap": {
          if (isBusy(p)) return showToast("Stop the crew first (Esc), then scrap.");
          const order = lastOrder(p);
          if (!order) return showToast("Nothing to scrap yet.");
          if (order.scrapped) return showToast("That shift is already scrapped.");
          if (!order.checkpoint) return showToast("Scrap needs a git repository: that order has no checkpoint to go back to.");
          return confirm("scrap");
        }
        case "cleanhouse":
          if (!p.foreman || busyFiring[p.id]) return;
          return confirm("clean");
        default:
          return undefined;
      }
    },
    [addHeat, busyFiring, confirm, latest, patch, quakeBox, review, say, selectedId, sfx, shoutWord, showToast, shutUp],
  );

  /** A mod switched on costs heat; Max swarm announces itself. */
  const onMod = useCallback(
    (id: SkillId, on: boolean) => {
      if (!on || !selectedId) return;
      addHeat(selectedId, costOf(id));
      if (id === "maxswarm") bannerWord("EVERYONE CLOCK IN", `Max swarm: the next order asks for ${MAX_SWARM}`);
    },
    [addHeat, bannerWord, selectedId],
  );

  const isReporting = (projectId: string, now: number) => (reportUntil[projectId] ?? 0) > now;

  return { pickSkill, onMod, isReporting };
}
