import type { Bot, BotStatus } from "../features/bots/bots";
import type { PaletteItem } from "../features/palette/palette";
import { bossName, isBusy, sessionTitle } from "../features/projects/floor";
import { GROUP_BYS, SORT_BYS } from "../features/projects/sideView";
import { EFFECTS } from "../features/settings/LookControls";
import { SETTINGS_TABS, type SettingsTab } from "../features/settings/Settings";
import { THEMES } from "../features/settings/theme";
import { folderName } from "../shared/format";
import type { Project, Settings } from "../shared/types";
import type { MenuEntry } from "../shared/ui/ContextMenu";

export type ProjectMenuActions = {
  askClose: (projectId: string) => void;
  startRename: (projectId: string) => void;
  copy: (text: string) => void;
  toggleFloor: () => void;
  openCrew: () => void;
  openFire: () => void;
};

/** The right-click menu on a project: short in the sidebar, fuller over its chat, with Copy over selected text. */
export function projectMenu(p: Project, where: "side" | "main", floorOpen: boolean, act: ProjectMenuActions, copy?: string): MenuEntry[] {
  const close: MenuEntry = { label: p.fresh ? "Discard draft" : "Close project", danger: true, onPick: () => act.askClose(p.id) };
  const rename: MenuEntry = { label: "Rename", onPick: () => act.startRename(p.id) };
  if (where === "side") return [rename, close];
  const items: MenuEntry[] = [];
  if (copy) items.push({ label: "Copy", onPick: () => act.copy(copy) }, "gap");
  items.push(rename);
  if (!p.fresh) {
    items.push({ label: floorOpen ? "Close the floor" : "Open the floor", onPick: act.toggleFloor });
    if (!p.bot) items.push({ label: p.team ? "Change crew…" : "Put a bot team on it…", onPick: act.openCrew });
    if (p.foreman) items.push({ label: `Fire ${bossName(p)}`, danger: true, onPick: act.openFire });
  }
  items.push("gap", close);
  return items;
}

export type BotMenuActions = {
  chat: (botId: string) => void;
  edit: (bot: Bot) => void;
  setStatus: (botId: string, status: BotStatus) => void;
  askClose: (projectId: string) => void;
};

/** The right-click menu on a bot in the sidebar; `chat` is its open chat, if there is one. */
export function botMenu(b: Bot, chat: Project | undefined, act: BotMenuActions): MenuEntry[] {
  const items: MenuEntry[] = [];
  if (b.status !== "fired") items.push({ label: "Chat", onPick: () => act.chat(b.id) });
  items.push({ label: "Edit look and instructions", onPick: () => act.edit(b) });
  if (b.status === "fired") items.push({ label: "Rehire", onPick: () => act.setStatus(b.id, "hire") });
  else {
    const benched = b.status === "bench";
    items.push({ label: benched ? "Off the bench" : "Add to bench", onPick: () => act.setStatus(b.id, benched ? "hire" : "bench") });
    items.push("gap", { label: `Fire ${b.name}`, danger: true, onPick: () => act.setStatus(b.id, "fired") });
  }
  if (chat) items.push("gap", { label: "Close chat", danger: true, onPick: () => act.askClose(chat.id) });
  return items;
}

export type PaletteContext = {
  selected?: Project;
  /** The open chat's own menu, offered under "This chat". */
  chatMenu: MenuEntry[];
  projects: Project[];
  bots: Bot[];
  settings: Settings;
  act: {
    shutUp: (projectId: string) => void;
    compact: (projectId: string) => void;
    clear: (projectId: string) => void;
    select: (projectId: string) => void;
    chatWithBot: (botId: string) => void;
    newProject: () => void;
    openHall: () => void;
    buildBot: () => void;
    openTrophies: () => void;
    patchSettings: (patch: Partial<Settings>) => void;
    openSettings: (tab: SettingsTab) => void;
  };
};

/** Everything the command palette offers, built when it opens. */
export function paletteItems({ selected, chatMenu, projects, bots, settings, act }: PaletteContext): PaletteItem[] {
  const items: PaletteItem[] = [];
  const set = act.patchSettings;
  if (selected && !selected.fresh) {
    if (isBusy(selected)) items.push({ id: "chat-shutup", group: "This chat", label: "Shut up", hint: "stop the foreman and crew", keys: settings.keys.shutUp, run: () => act.shutUp(selected.id) });
    if (!isBusy(selected)) items.push({ id: "chat-compact", group: "This chat", label: "Compact this chat", hint: "shorten its memory to free up context", run: () => act.compact(selected.id) });
    items.push({ id: "chat-clear", group: "This chat", label: "Clear this chat", hint: "end the session with no recap; the next order starts fresh", run: () => act.clear(selected.id) });
    for (const m of chatMenu) if (m !== "gap") items.push({ id: `chat-${m.label}`, group: "This chat", label: m.label, run: m.onPick });
  }
  for (const p of projects) {
    if (p.bot) continue;
    const where = [p.noProject ? "no folder" : folderName(p.root), p.machine?.name].filter(Boolean).join(" · ");
    items.push({ id: `p-${p.id}`, group: "Sessions", label: sessionTitle(p), hint: where, run: () => act.select(p.id) });
  }
  for (const b of bots) if (b.status !== "fired") items.push({ id: `b-${b.id}`, group: "Bots", label: b.name, hint: b.line, run: () => act.chatWithBot(b.id) });
  items.push(
    { id: "a-new", group: "Actions", label: "New project", keys: settings.keys.newProject, run: act.newProject },
    { id: "a-hall", group: "Actions", label: "Open the Break Room", hint: "bots", run: act.openHall },
    { id: "a-build", group: "Actions", label: "Build a new bot", run: act.buildBot },
    { id: "a-trophies", group: "Actions", label: "Achievements", run: act.openTrophies },
    { id: "a-sound", group: "Actions", label: settings.sound ? "Turn sound off" : "Turn sound on", run: () => set({ sound: !settings.sound }) },
  );
  const view = settings.sideView;
  for (const g of GROUP_BYS) if (g.id !== view.group) items.push({ id: `a-g-${g.id}`, group: "Actions", label: `Group projects by ${g.name.toLowerCase()}`, run: () => set({ sideView: { ...view, group: g.id } }) });
  for (const o of SORT_BYS) if (o.id !== view.sort) items.push({ id: `a-s-${o.id}`, group: "Actions", label: `Sort projects by ${o.name.toLowerCase()}`, run: () => set({ sideView: { ...view, sort: o.id } }) });
  for (const t of THEMES) items.push({ id: `l-${t.id}`, group: "Look", label: `Theme: ${t.name}`, hint: t.id === settings.theme ? "current" : t.desc, run: () => set({ theme: t.id }) });
  for (const e of EFFECTS) items.push({ id: `l-fx-${e.id}`, group: "Look", label: `Effects: ${e.name}`, hint: e.id === settings.effects ? "current" : undefined, run: () => set({ effects: e.id }) });
  for (const t of SETTINGS_TABS) items.push({ id: `s-${t.id}`, group: "Settings", label: `Settings: ${t.label}`, hint: t.blurb, run: () => act.openSettings(t.id) });
  return items;
}
