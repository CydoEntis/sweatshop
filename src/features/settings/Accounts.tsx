import type { Account, Accounts as Found } from "../../shared/api";
import type { Provider } from "../../shared/types";
import { AccountPill, InstallLine, useAccounts } from "../models/AccountBits";
import { accountState, HOW_TO } from "../models/accounts";
import { Skeleton } from "../../shared/ui/Skeleton";
import { Row, Seg } from "./controls";
import { ErrorNote } from "../../shared/ui/ErrorNote";
import { TrackerKeys } from "./TrackerKeys";

const AGENTS: { id: Provider; name: string }[] = [
  { id: "claude", name: "Claude Code" },
  { id: "codex", name: "Codex" },
];

export function Accounts({ agent, onAgent }: { agent: Provider; onAgent: (agent: Provider) => void }) {
  const { found, problem, checking, recheck } = useAccounts();
  return (
    <div className="col gap10">
      <div className="row-between">
        <p className="dim small">Sweatshop runs your own programs with your own logins.</p>
        <button type="button" className="btn-quiet small-btn" disabled={checking} onClick={recheck}>
          Check again
        </button>
      </div>
      {problem && <ErrorNote className="small" text={problem} />}
      {(Object.keys(HOW_TO) as (keyof Found)[]).map((id) => (
        <AccountRow key={id} id={id} account={found?.[id]} />
      ))}
      <Row title="New projects start with" desc="The foreman's agent on a new project. You can switch it per project in the model menu.">
        <Seg label="New projects start with" value={agent} options={AGENTS} onPick={onAgent} />
      </Row>
      <h4 className="set-label">Ticket trackers</h4>
      <TrackerKeys />
    </div>
  );
}

function AccountRow({ id, account }: { id: keyof Found; account?: Account }) {
  const how = HOW_TO[id];
  const state = accountState(account);
  return (
    <div className="account">
      <div className="row gap10">
        <span className="strong grow">{how.name}</span>
        <AccountPill state={state} />
      </div>
      {state === "checking" && <Skeleton rows={2} widths={["40%", "25%"]} label={`Checking ${how.name}`} />}
      {account?.who && <span className="small">{account.who}</span>}
      {account?.version && <span className="mono tiny dim">{account.version}</span>}
      {account?.detail && state !== "in" && <span className="tiny dim">{account.detail}</span>}
      {state === "missing" && (
        <span className="small dim">
          <InstallLine id={id} />
        </span>
      )}
      {state === "out" && (
        <span className="small dim">
          Run <code>{how.signIn}</code> in a terminal, then check again.
        </span>
      )}
    </div>
  );
}
