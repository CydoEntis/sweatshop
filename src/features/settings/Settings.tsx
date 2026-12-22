import { useState } from "react";
import { AccountList } from "../accounts/AccountList";
import { ConnectAccount } from "../accounts/ConnectAccount";
import type { ConnectTracker } from "../accounts/connections";
import type { Settings, ToastKind } from "../../shared/types";
import { Modal } from "../../shared/ui/Dialogs";
import { ICON as GLYPHS, Stroke } from "../../shared/ui/Icons";
import type { Bot } from "../bots/bots";
import type { Updates } from "../updates/useUpdates";
import { Accounts } from "./Accounts";
import { BotsPanel } from "./BotsPanel";
import { Effects } from "./Effects";
import { General } from "./General";
import { Machines } from "./Machines";
import { Notifications } from "./Notifications";
import { Permissions } from "./Permissions";
import { Shortcuts } from "./Shortcuts";
import { UpdatesPanel } from "./UpdatesPanel";

export { PERMISSIONS } from "./Permissions";

export type SettingsTab = "general" | "models" | "permissions" | "bots" | "notifications" | "effects" | "keys" | "machines" | "updates";

/** Line icons for the settings nav, drawn on a 24-unit grid. */
const ICON: Record<SettingsTab, string> = {
  general: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.9 1.2V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-2.9-1.2l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0-1.2-2.9H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.2-2.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 2.9-1.2V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 2.9 1.2l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0 1.2 2.9H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z",
  models: "M21 16V8l-9-5-9 5v8l9 5 9-5Z M3.3 7 12 12l8.7-5 M12 22V12",
  permissions: "M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z",
  bots: "M5 9h14v11H5Z M12 9V5 M9 14h.01 M15 14h.01 M12 3.5a1.5 1.5 0 1 0 0 .01",
  notifications: "M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9 M10.3 21a1.9 1.9 0 0 0 3.4 0",
  effects: "M12 22c4 0 7-3 7-7 0-4-3-6-4-10-2 2-3 4-3 6-1-1-2-2-2-4-3 2-5 5-5 8 0 4 3 7 7 7Z",
  keys: "M3 6h18v12H3Z M7 10h.01 M11 10h.01 M15 10h.01 M7 14h10",
  machines: "M3 4h18v12H3Z M8 20h8 M12 16v4",
  updates: "M12 3v12 M7 10l5 5 5-5 M5 21h14",
};

export const SETTINGS_TABS: { id: SettingsTab; label: string; blurb: string }[] = [
  { id: "general", label: "General", blurb: "How Sweatshop sounds and behaves." },
  { id: "models", label: "Models", blurb: "The agents on this computer and who they're signed in as." },
  { id: "permissions", label: "Permissions", blurb: "What the foreman and crew may do without asking." },
  { id: "bots", label: "Bots", blurb: "Named characters for your chats and bot teams." },
  { id: "notifications", label: "Notifications", blurb: "What pops up, where, and for how long." },
  { id: "effects", label: "Look & effects", blurb: "Theme, UI size, fire, shakes and stamped words." },
  { id: "keys", label: "Shortcuts", blurb: "Keys for the things you do all day." },
  { id: "machines", label: "Machines & accounts", blurb: "Other computers your projects can run on, over ssh, and the accounts tickets and pull requests come from." },
  { id: "updates", label: "Updates", blurb: "Your version, where updates come from, and the log for reporting problems." },
];

type Props = {
  settings: Settings;
  tab: SettingsTab;
  /** The system asks for reduced motion, which turns effects off whatever is picked here. */
  reducedBySystem: boolean;
  onTab: (tab: SettingsTab) => void;
  onChange: (s: Settings) => void;
  onReset: () => void;
  onClose: () => void;
  updates: Updates;
  /** Projects and bots working now, which a restart would stop. */
  working: number;
  bots: Bot[];
  onBreakRoom: () => void;
  onSaveBot: (bot: Bot) => void;
  trophies: { got: number; total: number };
  onTrophies: () => void;
  /** Shows a sample notification of this kind where notifications go. */
  onPreview: (kind: ToastKind) => void;
};

export function SettingsDialog(props: Props) {
  const { tab, onClose } = props;
  const here = SETTINGS_TABS.find((t) => t.id === tab) ?? SETTINGS_TABS[0]!;
  return (
    <Modal label="Settings" width={980} onClose={onClose}>
      <div className="set">
        <SettingsNav tab={tab} trophies={props.trophies} onTab={props.onTab} onTrophies={props.onTrophies} />
        <div className="set-body scrolly">
          <div className="row gap12 set-head">
            <span className="col gap2 grow">
              <h3 className="disp it set-h">{here.label}</h3>
              <span className="small dim">{here.blurb}</span>
            </span>
            <button type="button" className="close" aria-label="Close settings" onClick={onClose}>
              ×
            </button>
          </div>
          <TabBody {...props} />
        </div>
      </div>
    </Modal>
  );
}

function SettingsNav({ tab, trophies, onTab, onTrophies }: Pick<Props, "tab" | "trophies" | "onTab" | "onTrophies">) {
  return (
    <nav className="set-nav" aria-label="Settings sections">
      <h2 className="disp it set-title">Settings</h2>
      {SETTINGS_TABS.map((t) => (
        <button key={t.id} type="button" aria-current={tab === t.id ? "page" : undefined} className={`set-tab${tab === t.id ? " on" : ""}`} onClick={() => onTab(t.id)}>
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d={ICON[t.id]} />
          </svg>
          {t.label}
        </button>
      ))}
      <span className="grow" />
      <button type="button" className="set-trophies" onClick={onTrophies}>
        <Stroke d={GLYPHS.award} size={18} width={2} />
        <span className="col grow">
          <span className="strong">Achievements</span>
          <span className="mono small">
            {trophies.got} / {trophies.total}
          </span>
        </span>
        <span aria-hidden>›</span>
      </button>
    </nav>
  );
}

function TabBody(props: Props) {
  const { settings, onChange } = props;
  const patch = (change: Partial<Settings>) => onChange({ ...settings, ...change });
  switch (props.tab) {
    case "general":
      return <General settings={settings} onChange={onChange} onReset={props.onReset} onClose={props.onClose} />;
    case "models":
      return <Accounts agent={settings.agent} onAgent={(agent) => patch({ agent })} />;
    case "permissions":
      return <Permissions settings={settings} onChange={onChange} />;
    case "bots":
      return <BotsPanel bots={props.bots} onBreakRoom={props.onBreakRoom} onSave={props.onSaveBot} />;
    case "notifications":
      return <Notifications settings={settings} onChange={onChange} onPreview={props.onPreview} />;
    case "effects":
      return <Effects settings={settings} onChange={onChange} reducedBySystem={props.reducedBySystem} />;
    case "keys":
      return <Shortcuts keys={settings.keys} onKeys={(keys) => patch({ keys })} />;
    case "machines":
      return <MachinesTab machines={settings.machines} onMachines={(machines) => patch({ machines })} />;
    case "updates":
      return <UpdatesPanel updates={props.updates} working={props.working} channel={settings.updateChannel} onChannel={(updateChannel) => patch({ updateChannel })} />;
  }
}

/** Machines, then the accounts; opening an account's flow takes over the whole pane. */
function MachinesTab({ machines, onMachines }: { machines: Settings["machines"]; onMachines: (m: Settings["machines"]) => void }) {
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
