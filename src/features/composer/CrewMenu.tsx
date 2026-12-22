import { OptRow } from "./OptRow";

/** Who runs a project: the standard crew, or a bot team picked in its own dialog. */
export type CrewChoice = { label: string; team: boolean; canTeam: boolean; onStandard: () => void; onTeam: () => void };

/** Standard crew or bot team, as a dropdown's list. */
export function CrewMenu({ crew, onDone }: { crew: CrewChoice; onDone: () => void }) {
  return (
    <div className="opt-list" role="radiogroup" aria-label="Who runs this project">
      <OptRow on={!crew.team} title="Standard crew" desc="One foreman takes your orders and splits big ones among its own employees. Cheapest." onPick={() => (crew.onStandard(), onDone())} />
      <OptRow
        on={crew.team}
        title={crew.team ? "Bot team · change it" : "Bot team"}
        desc={crew.canTeam ? "One of your bots is PM and hands the work to other bots. Every bot is its own run, so it costs more." : "Build at least two bots first, on the Bots tab."}
        disabled={!crew.canTeam}
        onPick={() => (crew.onTeam(), onDone())}
      />
    </div>
  );
}
