import { useState } from "react";
import { AccountList } from "../accounts/AccountList";
import { ConnectAccount } from "../accounts/ConnectAccount";
import type { ConnectTracker } from "../accounts/connections";
import type { Settings } from "../../shared/types";
import { ICON as GLYPHS, Stroke } from "../../shared/ui/Icons";
import { Machines } from "./Machines";

/** Machines, then the accounts; opening an account's flow takes over the whole pane. */
export function MachinesTab({ machines, onMachines }: { machines: Settings["machines"]; onMachines: (m: Settings["machines"]) => void }) {
  const [flow, setFlow] = useState<{ tracker: ConnectTracker; connected: boolean }>();
  if (flow)
    return (
      <div className="col gap14">
        <button type="button" className="cn-back" onClick={() => setFlow(undefined)}>
          <Stroke d={GLYPHS.left} size={14} width={2.5} />
          Machines &amp; accounts
        </button>
        <ConnectAccount tracker={flow.tracker} connected={flow.connected} onDone={() => setFlow(undefined)} />
      </div>
    );
  return (
    <div className="col gap16">
      <Machines machines={machines} onMachines={onMachines} />
      <h4 className="set-label">Accounts</h4>
      <AccountList onOpen={(tracker, connected) => setFlow({ tracker, connected })} />
    </div>
  );
}
