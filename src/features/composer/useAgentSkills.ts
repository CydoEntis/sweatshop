import { useEffect, useState } from "react";
import { agentSkills, errorText, remoteOf } from "../../shared/api";
import type { AgentSkill, Project } from "../../shared/types";

export type SkillList = { skills: AgentSkill[]; error?: string; loading?: boolean };

/** Where an agent's skills are looked up: a project without a folder of its own uses the clone folder. */
function skillPlace(p: Project, cloneInto: string) {
  const folder = p.noProject || !p.root ? cloneInto : p.folder || p.root;
  return { folder, key: `${p.provider}|${p.machine?.id ?? ""}|${folder}` };
}

/** The agent's own skills, by agent, machine and folder: each agent is asked once per place. */
export function useAgentSkills(selected: Project | undefined, cloneInto: string) {
  const [lists, setLists] = useState<Record<string, SkillList>>({});
  const place = selected && skillPlace(selected, cloneInto);

  useEffect(() => {
    if (!selected || !place?.folder || lists[place.key]) return;
    const { key, folder } = place;
    setLists((all) => ({ ...all, [key]: { skills: [], loading: true } }));
    agentSkills(selected.provider, folder, remoteOf(selected.machine)).then(
      (skills) => setLists((all) => ({ ...all, [key]: { skills } })),
      (e: unknown) => setLists((all) => ({ ...all, [key]: { skills: [], error: errorText(e) } })),
    );
  }, [place?.key]); // a new place is the only reason to ask again

  return (p: Project): SkillList => {
    const at = skillPlace(p, cloneInto);
    return lists[at.key] ?? { skills: [], loading: Boolean(at.folder) };
  };
}
