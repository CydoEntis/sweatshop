import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent } from "react";
import { shiftFeat } from "../features/achievements/shiftFeat";
import { TrophiesDialog, Unlocked } from "../features/achievements/Trophies";
import { useAchievements } from "../features/achievements/useAchievements";
import { Alerts } from "../features/alerts/Alerts";
import { CrashGuard, PaneCrash } from "../features/problems/CrashGuard";
import { ProblemCards } from "../features/problems/ProblemCards";
import { useAlerts } from "../features/alerts/useAlerts";
import { BotDefs } from "../features/bots/BotPortrait";
import { blankBot, type Bot } from "../features/bots/bots";
import { BreakRoom } from "../features/bots/BreakRoom";
import { useBots } from "../features/bots/useBots";
import { useCopyOnSelect } from "../features/chat/useCopyOnSelect";
import { useAgentSkills } from "../features/composer/useAgentSkills";
import { useBtw } from "../features/composer/useBtw";
import { useQueue } from "../features/composer/useQueue";
import { useSkillPicks } from "../features/composer/useSkillPicks";
import { findHelper, projectTokens } from "../features/crew/crew";
import { CrewDialog } from "../features/crew/CrewDialog";
import { HelperSession } from "../features/crew/HelperSession";
import { useCrewActions, type FireOptions } from "../features/crew/useCrewActions";
import { FactoryFloor } from "../features/factory/FactoryFloor";
import { FactoryTab } from "../features/factory/FactoryTab";
import { HandIn } from "../features/factory/HandIn";
import { PullsPage } from "../features/pulls/PullsPage";
import { PullsSide } from "../features/pulls/PullsSide";
import { checkState, filterRows, inScope, type PullScope } from "../features/pulls/pulls";
import { usePulls } from "../features/pulls/usePulls";
import { TicketsPage } from "../features/tickets/TicketsPage";
import { TicketsSide } from "../features/tickets/TicketsSide";
import { NO_FILTERS, workOrder, type Filters, type Row } from "../features/tickets/tickets";
import { useTickets } from "../features/tickets/useTickets";
import { tally, allJobs } from "../features/factory/line";
import { useFactory } from "../features/factory/useFactory";
import { hints } from "../features/onboarding/hints";
import { FirstRun, type SetupResult } from "../features/onboarding/FirstRun";
import { CommandPalette } from "../features/palette/CommandPalette";
import { freshProject, isBusy, newId, projectLabel } from "../features/projects/floor";
import { Sidebar, type Section } from "../features/projects/Sidebar";
import { PaneHead, ScoreCard, TitleBar } from "../features/projects/TopBar";
import { useFiles } from "../features/projects/useFiles";
import { useFloor } from "../features/projects/useFloor";
import { useFolders } from "../features/projects/useFolders";
import { useOrders } from "../features/projects/useOrders";
import { useProjectActions } from "../features/projects/useProjectActions";
import { effectsOf } from "../features/rage/effects";
import { levelForHeat } from "../features/rage/heat";
import { moodOf } from "../features/rage/mood";
import { BonusPops, EmptyFloor } from "../features/rage/Overlays";
import { LEVELS } from "../features/rage/rage";
import { useBlip } from "../shared/useBlip";
import { useFire } from "../features/rage/useFire";
import { useHeat } from "../features/rage/useHeat";
import { useRage } from "../features/rage/useRage";
import { useRageFx } from "../features/rage/useRageFx";
import { useScore } from "../features/rage/useScore";
import { useStage } from "../features/rage/useStage";
import { PERMISSIONS, SettingsDialog, type SettingsTab } from "../features/settings/Settings";
import { useSettings } from "../features/settings/useSettings";
import { useUpdates } from "../features/updates/useUpdates";
import { play, type Sound } from "../shared/sound";
import type { RageLevel, ToastKind } from "../shared/types";
import { ContextMenu, type MenuAt } from "../shared/ui/ContextMenu";
import { TokensDialog } from "../features/crew/TokensDialog";
import { CloseConfirm, ShiftConfirms } from "./Confirms";
import { FxLayer } from "./FxLayer";
import { botMenu, paletteItems, projectMenu, type ProjectMenuActions } from "./menus";
import { ProjectPane, type Insert, type PaneActions } from "./ProjectPane";
import { useClock } from "./useClock";
import { useCompact } from "./useCompact";
import { useSendOrder } from "./useSendOrder";
import { useShortcuts } from "./useShortcuts";
import { reportError } from "../shared/problems";
import { clearSaves } from "../shared/saves";
import { guardOf } from "../features/sandbox/sandbox";
import { useSandboxSupport } from "../features/sandbox/useSandboxSupport";
import { useContainerStatus } from "../features/sandbox/useContainerStatus";
import { errorText, trackerTicketText, type HandedIn } from "../shared/api";

const TOAST_MS = 2600;

/** Calm, Stern, Livid, UNHINGED, and boiling over. */
const MAIN_BG = [
  "var(--bg)",
  "linear-gradient(to top, color-mix(in srgb, var(--accent) 8%, transparent), transparent 35%), var(--bg)",
  "linear-gradient(to top, #FF5A1F2E, transparent 45%), radial-gradient(ellipse 120% 70% at 50% 100%, #FF5A1F24, var(--bg) 78%)",
  "linear-gradient(to top, #FF1F3D44, transparent 55%), radial-gradient(ellipse 120% 70% at 50% 100%, #FF1F3D4D, var(--bg) 78%)",
  "linear-gradient(to top, #FF1F3D66, transparent 65%), radial-gradient(ellipse 120% 80% at 50% 100%, #FF1F3D66, var(--bg) 80%)",
] as const;
const VIGNETTE = ["none", "inset 0 0 0 1px color-mix(in srgb, var(--accent) 8%, transparent)", "inset 0 0 80px #FF5A1F26", "inset 0 0 140px #FF1F3D40", "inset 0 0 180px #FF1F3D66"] as const;
const TOP_BAR = ["3px", "4px", "6px", "8px", "8px"] as const;

type ModalId = "fire" | "clean" | "scrap" | "settings" | "tokens" | "hall" | "crew" | "trophies";
/** The open right-click menu: on a project in the sidebar, or anywhere in the main pane. */
type ProjectMenuAt = { projectId: string; at: MenuAt; where: "side" | "main"; copy?: string };

export default function App() {
  const floorApi = useFloor();
  const { floor, floorRef, selected, latest, selectedNow, select, patch } = floorApi;
  const { settings, setSettings, patchSettings, settingsRef, systemReduced, reduced } = useSettings();
  const updates = useUpdates(settings.updateChannel);
  const [toast, flashToast] = useBlip<string | undefined>(undefined);
  const showToast = useCallback((text: string) => flashToast(text, TOAST_MS), [flashToast]);
  const sfx = useCallback(
    (sound: Sound) => {
      if (settingsRef.current.sound) play(sound);
    },
    [settingsRef],
  );

  const [modal, setModal] = useState<ModalId>();
  const closeModal = useCallback(() => setModal(undefined), []);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>("general");
  /** The bot the Break Room opens on, in its builder. */
  const [hallBot, setHallBot] = useState<Bot>();
  const [floorOpen, setFloorOpen] = useState(false);
  const toggleFloor = useCallback(() => setFloorOpen((o) => !o), []);
  const closeFloor = useCallback(() => setFloorOpen(false), []);
  const [session, setSession] = useState<{ projectId: string; helperId: string }>();
  const [menu, setMenu] = useState<ProjectMenuAt>();
  const closeMenu = useCallback(() => setMenu(undefined), []);
  const [botMenuAt, setBotMenuAt] = useState<{ botId: string; at: MenuAt }>();
  const [palette, setPalette] = useState(false);
  // In a narrow window the sidebar is a drawer over the page.
  const [drawer, setDrawer] = useState(false);
  const togglePalette = useCallback(() => setPalette((o) => !o), []);
  /** Words put into the message box from the chat: a quote, or an order to change and resend. */
  const [insert, setInsert] = useState<Insert>();
  const toBox = useCallback((text: string, mode: Insert["mode"]) => setInsert((i) => ({ n: (i?.n ?? 0) + 1, text, mode })), []);
  /** A question put away with Escape, by project: the reply it came in. */
  const [askAway, setAskAway] = useState<Record<string, string>>({});

  const stage = useStage();
  const heat = useHeat(floorRef);
  const fx = useRageFx({ sfx, settingsRef, reduced });
  const fxRef = useFire({ stage, heat, settingsRef, reduced });
  const score = useScore({ stage, heat, fxRef, showToast });
  const totals = useMemo(
    () =>
      floor.projects.reduce(
        (sum, p) => {
          const t = projectTokens(p);
          return { total: sum.total + t.total, wasted: sum.wasted + t.wasted };
        },
        { total: 0, wasted: 0 },
      ),
    [floor.projects],
  );
  const { progress, unlocks, trophies, feat, clearUnlocks, previewUnlock } = useAchievements({ sfx, award: score.award, score: score.stats.score, tokens: totals.total });
  const rage = useRage({ floorRef, heat, fx, fxRef, stage, score, feat, sfx, showToast, reduced });
  const { now, burnHistory } = useClock({ coolTick: heat.coolTick, expireStreak: score.expireStreak, selectedNow });

  const onChatOpened = useCallback(() => {
    setModal(undefined);
    setFloorOpen(false);
  }, []);
  const { bots, botsRef, findBot, recordJob, chatWithBot, saveBot, setBotStatus, forgetBot } = useBots({ floor: floorApi, feat, shoutWord: fx.shoutWord, sfx, showToast, onChatOpened });
  /** The sidebar's section. Factory, Tickets and Pull requests fill the main pane instead of a chat; picking a chat puts them away. */
  const [section, setSection] = useState<Section>("projects");
  const page = section === "factory" || section === "tickets" || section === "pulls" ? section : "chat";
  const factoryOpen = page === "factory";
  const [factoryRepo, setFactoryRepo] = useState("");
  const [factoryJob, setFactoryJob] = useState<string>();
  const [factorySetup, setFactorySetup] = useState<{ repo?: string }>();
  /** Where the Pull requests page's back link goes, when it was opened from a chat or the floor. */
  const [pullsBack, setPullsBack] = useState<{ label: string; go: () => void }>();
  const [ticketFilters, setTicketFilters] = useState<Filters>(NO_FILTERS);
  const [pasting, setPasting] = useState(false);
  /** The last chat open, so going back to Projects or Bots from a page shows it again. */
  const lastChat = useRef<string>(undefined);
  const openPage = useCallback(
    (to: "factory" | "tickets" | "pulls") => {
      setSection(to);
      setModal(undefined);
      // Nothing selected, so picking the same chat again still counts as a new pick and leaves the page.
      select(undefined);
    },
    [select],
  );
  const openFactory = useCallback(
    (repo?: string) => {
      if (repo !== undefined) setFactoryRepo(repo);
      openPage("factory");
    },
    [openPage],
  );
  const onSection = useCallback(
    (to: Section) => {
      if (to === "factory" || to === "tickets" || to === "pulls") {
        if (to === "pulls") setPullsBack(undefined);
        return openPage(to);
      }
      setSection(to);
      const last = lastChat.current && latest(lastChat.current);
      if (!floorRef.current.selectedId && last && Boolean(last.bot) === (to === "bots")) select(last.id);
    },
    [floorRef, latest, openPage, select],
  );
  const openFactoryJob = useCallback(
    (dir: string) => {
      openFactory();
      setFactoryJob(dir);
    },
    [openFactory],
  );
  useEffect(() => {
    if (!floor.selectedId) return;
    lastChat.current = floor.selectedId;
    setSection(latest(floor.selectedId)?.bot ? "bots" : "projects");
  }, [floor.selectedId, latest]);
  const { alerts, unread, dismissAlert, openAlert, previewAlert, notifyEnd, notifyFactory } = useAlerts({ floor: floorApi, settingsRef, botsRef, openFactoryJob });
  const factory = useFactory({ looking: factoryOpen, award: score.award, feat, notifyFactory, showToast });
  const sandbox = useSandboxSupport();
  const { docker } = useContainerStatus();
  const factoryTally = tally(allJobs(factory.view), factory.view?.active ?? []);
  const pulls = usePulls({ projects: floor.projects, factory: factory.view, looking: page === "pulls" });
  const folders = useFolders({ floor: floorApi, showToast });
  const tickets = useTickets({ factory: factory.view, folders: folders.recent, looking: page === "tickets", onHandedIn: () => void factory.refresh() });
  const openPulls = useCallback(
    (scope: PullScope, back?: { label: string; go: () => void }) => {
      pulls.setScope(scope);
      setPullsBack(back);
      openPage("pulls");
    },
    [openPage, pulls],
  );
  const openRows = pulls.rows.filter((r) => r.pull.state === "open");
  const factoryPulls = inScope(openRows, { kind: "factory" });
  const pullsNeeding = filterRows(openRows, "review").length;
  const pullsFailing = filterRows(openRows, "failing").length > 0;
  /** The pull requests of a project's repo, with a way back to its chat. */
  const openProjectPulls = useCallback(
    (projectId: string) => {
      const source = pulls.sources.find((s) => s.projectIds.includes(projectId));
      const repo = source && pulls.loaded[source.key]?.page?.repo;
      openPulls(repo ? { kind: "repo", repo } : { kind: "all" }, { label: "Chat", go: () => select(projectId) });
    },
    [openPulls, pulls.loaded, pulls.sources, select],
  );
  useCopyOnSelect(settings.copyOnSelect, showToast);

  const onReplyEnd = useCallback(
    (projectId: string, replyId: string) => {
      notifyEnd(projectId, replyId);
      const shift = shiftFeat(latest(projectId), replyId);
      if (shift) feat(shift);
    },
    [feat, latest, notifyEnd],
  );
  const fireRef = useRef<(projectId: string, opts?: FireOptions) => Promise<void>>(async () => undefined);
  const autoFire = useCallback((projectId: string) => void fireRef.current(projectId, { auto: true }), []);
  const orders = useOrders({ floor: floorApi, settingsRef, botsRef, recordJob, sfx, bannerWord: fx.bannerWord, showToast, replied: score.replied, onReplyEnd, onWarnedFailure: autoFire });

  const onClosed = useCallback((projectId: string) => setSession((s) => (s?.projectId === projectId ? undefined : s)), []);
  const projects = useProjectActions({ floor: floorApi, settingsRef, feat, stopReply: orders.stopReply, showToast, closeFloor, onClosed });
  const { newProject, askClose } = projects;
  /** "Work on it": the ticket goes into the box of a chat on its repo, to edit and send. A new chat opens there if none is. */
  const workOnTicket = useCallback(
    async (repo: string, t: Row) => {
      let text = "";
      try {
        text = await trackerTicketText(t.spot, t.key);
      } catch (e) {
        showToast(`Couldn't read the ticket, so only its title went in: ${errorText(e)}`);
      }
      const order = workOrder(t, text);
      const here = floorRef.current.projects.find((p) => !p.bot && !p.noProject && !p.machine && (p.root === repo || p.folder === repo));
      if (here) {
        select(here.id);
      } else {
        const p = freshProject(settingsRef.current.agent, settingsRef.current.sandbox);
        floorApi.dispatch({ type: "add", project: p });
        await folders.pickFolder(p.id, repo);
      }
      toBox(order, "edit");
      showToast(`${t.source === "github" ? `#${t.key}` : t.key} is in the message box. Edit it, then send.`);
    },
    [floorApi, floorRef, folders, select, settingsRef, showToast, toBox],
  );
  const files = useFiles({ latest, showToast });
  const skillsFor = useAgentSkills(selected, folders.cloneInto);
  const btw = useBtw({ latest, settingsRef, feat, showToast });
  const queue = useQueue();
  const onSlipped = useCallback((helperIds: string[]) => setSession((s) => (s && helperIds.includes(s.helperId) ? undefined : s)), []);
  const crew = useCrewActions({
    floor: floorApi,
    fx,
    score,
    sfx,
    addHeat: rage.addHeat,
    feat,
    showToast,
    findBot,
    setBotStatus,
    stopReply: orders.stopReply,
    runOrder: orders.runOrder,
    dropQueue: queue.drop,
    closeModal,
    onSlipped,
  });
  fireRef.current = crew.fire;
  const skills = useSkillPicks({ floor: floorApi, crew, fx, sfx, addHeat: rage.addHeat, showToast, confirm: setModal });
  const dismissAsk = useCallback((projectId: string, replyId: string) => setAskAway((a) => ({ ...a, [projectId]: replyId })), []);
  const compacting = useCompact({ floor: floorApi, runOrder: orders.runOrder, showToast });
  const { send, sendQueuedNow } = useSendOrder({
    floor: floorApi,
    botsRef,
    findBot,
    recordJob,
    heatOf: heat.heatOf,
    score,
    orderLanded: rage.orderLanded,
    feat,
    showToast,
    clockIn: orders.clockIn,
    runOrder: orders.runOrder,
    listChanged: orders.listChanged,
    crew,
    queue,
    askAway,
    dismissAsk,
  });
  useShortcuts({ settingsRef, selectedNow, togglePalette, newProject, toggleFloor, shutUp: crew.shutUp });
  useEffect(() => {
    hints.setPaused(!settings.onboarded);
  }, [settings.onboarded]);

  const openHall = useCallback((bot?: Bot) => {
    setHallBot(bot);
    setModal("hall");
  }, []);
  const buildBot = useCallback(() => openHall(blankBot(newId("bot"))), [openHall]);
  const openSettings = useCallback((tab: SettingsTab) => {
    setSettingsTab(tab);
    setModal("settings");
  }, []);
  const openTrophies = useCallback(() => {
    setModal("trophies");
    feat({ type: "opened" });
    clearUnlocks();
  }, [clearUnlocks, feat]);
  const openHelper = useCallback(
    (projectId: string, helperId: string) => {
      select(projectId);
      setSession({ projectId, helperId });
    },
    [select],
  );
  /** A sample card of one kind, from Settings → Notifications. */
  const previewToast = useCallback((kind: ToastKind) => (kind === "achievement" ? previewUnlock() : previewAlert(kind)), [previewAlert, previewUnlock]);
  /** The setup is done: it opens the folder it was given as the first project, or ends on the empty floor; "Hire your first bot" opens the builder. */
  const finishSetup = useCallback(
    async ({ folder, hire }: SetupResult) => {
      select(undefined);
      if (hire) buildBot();
      if (!folder) return;
      const p = freshProject(settingsRef.current.agent, settingsRef.current.sandbox);
      floorApi.dispatch({ type: "add", project: p });
      await folders.pickFolder(p.id, folder);
    },
    [buildBot, floorApi, folders, select, settingsRef],
  );

  /** Esc closes the top thing first: a dialog, then a helper's session. With nothing open, and Esc as the Shut up key, it's Shut up. */
  const onRootKey = (e: ReactKeyboardEvent) => {
    if (e.key !== "Escape" || e.defaultPrevented) return;
    if (drawer) return setDrawer(false);
    if (modal) return setModal(undefined);
    if (session) return setSession(undefined);
    if (settings.keys.shutUp === "Escape" && selected && isBusy(selected)) void crew.shutUp(selected.id);
  };

  /** A pick in the drawer closes it; the section menu, menus and fields in it keep it open. */
  useEffect(() => {
    if (modal) setDrawer(false);
  }, [modal]);

  const closeDrawerOnPick = (e: ReactMouseEvent) => {
    if (!(e.target instanceof Element) || !e.target.closest(".side")) return;
    if (!e.target.closest("button, [role=button], a") || e.target.closest(".sec-btn, .side-foot, .side-new, [role=menu], input, select, [aria-haspopup]")) return;
    setDrawer(false);
  };

  const onMainMenu = (e: ReactMouseEvent) => {
    // Typing fields keep the system menu for cut, copy and paste.
    if (!selected || (e.target instanceof Element && e.target.closest("textarea, input"))) return;
    e.preventDefault();
    setMenu({ projectId: selected.id, at: { x: e.clientX, y: e.clientY }, where: "main", copy: window.getSelection()?.toString() ?? "" });
  };

  const heatHere = selected ? heat.heats[selected.id] ?? 0 : 0;
  const level: RageLevel = heat.boiling ? 3 : levelForHeat(heatHere);
  const effects = effectsOf(settings.effects, systemReduced);
  /** The window's glow: the level, or boiling over past the top of it, as far as the effects level lets it go. */
  const glow = Math.min(heat.boiling ? 4 : level, effects.glow);
  /** The rage level as the effects level lets it show. */
  const shownLevel = Math.min(level, effects.glow) as RageLevel;
  const accent = LEVELS[shownLevel].color;
  const { mood } = moodOf(selected, level, heatHere, heat.boiling);
  const openSession = session && latest(session.projectId);
  const sessionHelper = openSession && session ? findHelper(openSession, session.helperId) : undefined;
  const menuProject = menu && latest(menu.projectId);
  const menuBot = botMenuAt && bots.find((b) => b.id === botMenuAt.botId);
  const closingProject = projects.closing && latest(projects.closing);

  const menuActions: ProjectMenuActions = {
    askClose,
    startRename: projects.setRenaming,
    copy: (text) => void navigator.clipboard.writeText(text).catch((e: unknown) => reportError("Couldn't copy", e)),
    toggleFloor,
    openCrew: () => setModal("crew"),
    openFire: () => setModal("fire"),
  };

  const paneActions: PaneActions = {
    toast: showToast,
    toBox,
    openHelper,
    download: files.download,
    send,
    pickSkill: skills.pickSkill,
    onMod: skills.onMod,
    shutUp: crew.shutUp,
    onAngryKey: rage.onAngryKey,
    onTyped: rage.onTyped,
    slip: crew.slip,
    slipFinished: crew.slipFinished,
    fireHelper: crew.fireHelper,
    patch,
    pickFolder: folders.pickFolder,
    browse: folders.browse,
    cloneRepo: folders.cloneRepo,
    pickCloneInto: folders.pickCloneInto,
    noProject: folders.noProject,
    addMachine: () => openSettings("machines"),
    dropFiles: files.dropFiles,
    switchAgent: projects.switchAgent,
    setCrew: crew.setCrew,
    openCrew: () => setModal("crew"),
    askBtw: btw.askBtw,
    closeBtw: btw.closeBtw,
    unqueue: queue.remove,
    requeue: queue.rewrite,
    sendQueuedNow,
    putAskAway: dismissAsk,
    compact: compacting.compact,
    freshStart: compacting.freshStart,
    clear: compacting.clear,
  };

  return (
    <div ref={stage.root} className={`app${fx.quaking && !reduced ? " boil" : ""}${reduced ? " still" : ""} fx-${settings.effects}${effects.edge && glow >= 3 ? " burning" : ""}`} style={{ borderTop: `${TOP_BAR[glow]} solid ${accent}` }} onKeyDown={onRootKey}>
      <BotDefs />
      <div className="vignette" aria-hidden style={{ boxShadow: VIGNETTE[glow] }} />
      <TitleBar level={shownLevel} onSide={() => setDrawer(!drawer)} palette={{ keys: settings.keys.palette, onOpen: () => setPalette(true) }} update={updates.offer && { version: updates.offer.version, onOpen: () => openSettings("updates") }} />
      <div className={`body${drawer ? " drawer-open" : ""}`} onClick={drawer ? closeDrawerOnPick : undefined}>
        <div className="side-scrim" onClick={() => setDrawer(false)} aria-hidden />
        <Sidebar
          score={
            <ScoreCard
              accent={accent}
              score={score.stats.score}
              shown={score.shown}
              bump={score.bump}
              still={reduced}
              streak={score.stats.streak}
              streakSince={score.stats.lastReplyAt}
              now={now}
              scoreRef={stage.score}
              pops={score.pops && effects.pops && settings.popups && <BonusPops pops={score.pops} color={accent} />}
              trophies={trophies}
              onOpen={openTrophies}
            />
          }
          view={settings.sideView}
          onView={(sideView) => patchSettings({ sideView })}
          projects={floor.projects}
          selectedId={floor.selectedId}
          heats={heat.heats}
          now={now}
          justIn={projects.justIn}
          onSelect={select}
          onNew={newProject}
          newKey={settings.keys.newProject}
          renaming={projects.renaming}
          onStartRename={projects.setRenaming}
          onRename={projects.rename}
          onMenu={(projectId, at) => setMenu({ projectId, at, where: "side" })}
          machines={settings.machines}
          access={{
            name: PERMISSIONS.find((o) => o.id === (selected?.permissionMode ?? settings.permissionMode))?.name ?? settings.permissionMode,
            danger: (selected?.permissionMode ?? settings.permissionMode) === "bypassPermissions",
          }}
          onAddMachine={() => openSettings("machines")}
          onSettings={() => openSettings("general")}
          unread={unread}
          section={section}
          onSection={onSection}
          pullCounts={pulls.counts}
          onPulls={openProjectPulls}
          pages={{
            factory: {
              list: (
                <FactoryTab
                  view={factory.view}
                  showing={factoryOpen}
                  repo={factoryRepo}
                  onOpen={openFactory}
                  onSetup={() => {
                    openFactory();
                    setFactorySetup({});
                  }}
                />
              ),
              waiting: factoryTally.waiting,
              running: factoryTally.running,
            },
            tickets: {
              list: (
                <TicketsSide
                  tickets={tickets}
                  onNewFactory={() => {
                    openFactory();
                    setFactorySetup({});
                  }}
                />
              ),
              batch: tickets.batch.length,
            },
            pulls: { list: <PullsSide pulls={pulls} />, needs: pullsNeeding, failing: pullsFailing },
          }}
          bots={{
            roster: bots,
            onChat: chatWithBot,
            onHall: () => openHall(),
            onBuild: buildBot,
            onMenu: (botId, at) => setBotMenuAt({ botId, at }),
          }}
        />
        <main className="main" style={{ background: MAIN_BG[glow] }} onContextMenu={onMainMenu}>
          {selected && page === "chat" && (
            <PaneHead
              project={selected}
              tokens={totals.total}
              wasted={totals.wasted}
              guard={guardOf({ provider: selected.provider, permissionMode: selected.permissionMode ?? settings.permissionMode, mode: selected.sandbox ?? "off", support: sandbox, docker, remote: Boolean(selected.machine) })}
              onTokens={() => setModal("tokens")}
              pulls={pulls.counts[selected.id]}
              onPulls={() => openProjectPulls(selected.id)}
            />
          )}
          {page === "pulls" ? (
            <CrashGuard where="Pull requests" fallback={(crash, retry) => <PaneCrash crash={crash} retry={retry} what="The pull requests page" still="Nothing was changed on GitHub. Try again, or open a project." />}>
              <PullsPage pulls={pulls} now={now} back={pullsBack} onOpenJob={openFactoryJob} onCopied={showToast} />
            </CrashGuard>
          ) : page === "tickets" ? (
            <CrashGuard where="Tickets" fallback={(crash, retry) => <PaneCrash crash={crash} retry={retry} what="The tickets page" still="Nothing was handed in or changed. Try again, or open a project." />}>
              <TicketsPage
                tickets={tickets}
                filters={ticketFilters}
                onFilters={setTicketFilters}
                now={now}
                act={{
                  onOpenJob: openFactoryJob,
                  onWork: (repo, t) => void workOnTicket(repo, t),
                  onFactory: (repo) => {
                    openFactory();
                    setFactorySetup({ repo });
                  },
                  onPaste: () => setPasting(true),
                  onCopied: showToast,
                }}
              />
            </CrashGuard>
          ) : factoryOpen ? (
            <CrashGuard where="The factory" fallback={(crash, retry) => <PaneCrash crash={crash} retry={retry} what="The factory floor" still="Jobs keep running in the background. Try again, or open a project." />}>
              <FactoryFloor
                view={factory.view}
                error={factory.error}
                onRetry={() => void factory.refresh()}
                burst={factory.burst}
                sentBack={factory.sentBack}
                now={now}
                act={factory.act}
                repo={factoryRepo}
                onRepo={setFactoryRepo}
                openJob={factoryJob}
                onOpenJob={setFactoryJob}
                setup={factorySetup}
                onSetup={setFactorySetup}
                folders={folders.recent}
                agent={settings.agent}
                phaseColors={settings.phaseColors}
                onPhaseColors={(phaseColors) => patchSettings({ phaseColors })}
                shake={fx.quakeAll}
                pulls={{ open: factoryPulls.length, failing: factoryPulls.some((r) => checkState(r.pull.checks) === "fail"), onOpen: () => openPulls({ kind: "factory" }, { label: "Floor", go: () => openFactory() }) }}
                onTickets={(repo) => {
                  tickets.showFor(repo);
                  openPage("tickets");
                }}
              />
            </CrashGuard>
          ) : selected ? (
            <CrashGuard key={selected.id} where="A chat" fallback={(crash, retry) => <PaneCrash crash={crash} retry={retry} />}>
            <ProjectPane
              project={selected}
              bots={bots}
              settings={settings}
              level={level}
              accent={accent}
              mood={mood}
              now={now}
              reporting={skills.isReporting(selected.id, now)}
              burnHistory={burnHistory}
              busy={isBusy(selected) || Boolean(crew.busyFiring[selected.id])}
              stopping={Boolean(crew.stopping[selected.id])}
              floorOpen={floorOpen}
              onToggleFloor={toggleFloor}
              onCloseFloor={closeFloor}
              note={toast}
              boxClass={fx.boxClass}
              boxRef={stage.box}
              recent={folders.recent}
              cloning={folders.cloning[selected.id]}
              cloneInto={folders.cloneInto}
              agentSkills={skillsFor(selected)}
              btw={btw.btws[selected.id]}
              insert={insert}
              queued={queue.queue[selected.id] ?? []}
              askAway={askAway[selected.id]}
              act={paneActions}
            />
            </CrashGuard>
          ) : (
            <EmptyFloor onNew={newProject} onChat={projects.startChat} />
          )}
          {sessionHelper && openSession && page === "chat" && (
            <HelperSession
              helper={sessionHelper.helper}
              folder={openSession.folder}
              now={now}
              back={projectLabel(openSession)}
              onClose={() => setSession(undefined)}
              onSlip={() => crew.slip(openSession.id, [sessionHelper.helper.id])}
              onFire={openSession.provider === "claude" && !openSession.team && !openSession.machine ? (helperId) => void crew.fireHelper(openSession.id, helperId) : undefined}
              onAsk={(words) => {
                setSession(undefined);
                toBox(words, "edit");
              }}
              onToast={showToast}
            />
          )}
        </main>
      </div>
      {pasting && tickets.pasteRepo && (
        <HandIn
          repos={tickets.repos}
          repo={tickets.pasteRepo}
          onRepo={tickets.pickPasteRepo}
          onHandIn={(text, pasted) => factory.act<HandedIn>({ do: "handIn", repo: tickets.pasteRepo ?? "", text, pasted })}
          onClose={() => setPasting(false)}
        />
      )}
      {!settings.onboarded && <FirstRun settings={settings} reducedBySystem={systemReduced} onSettings={patchSettings} onFinish={(result) => void finishSetup(result)} />}
      <FxLayer canvasRef={stage.canvas} flash={fx.flash} shout={fx.shout} banner={fx.banner} accent={accent} words={effects.stamps && settings.words} />
      <ShiftConfirms ask={modal} project={selected} onClose={closeModal} onFire={(id) => void crew.fire(id)} onClean={(id) => void crew.cleanHouse(id)} onScrap={(id) => void crew.scrap(id)} />
      {menu && menuProject && <ContextMenu at={menu.at} label={`${projectLabel(menuProject)} actions`} onClose={closeMenu} items={projectMenu(menuProject, menu.where, floorOpen, menuActions, menu.copy)} />}
      {modal === "trophies" && <TrophiesDialog progress={progress} stats={score.stats} onClose={closeModal} />}
      <Alerts
        spot={settings.notify.spot}
        top={
          <>
            <ProblemCards />
            {settings.notify.inApp && settings.effects !== "off" && unlocks[0] && settings.notify.kinds.achievement && <Unlocked key={unlocks[0].id} a={unlocks[0]} onOpen={openTrophies} />}
          </>
        }
        alerts={settings.notify.inApp ? alerts : []}
        onDismiss={dismissAlert}
        onOpen={openAlert}
      />
      {botMenuAt && menuBot && (
        <ContextMenu
          at={botMenuAt.at}
          label="Bot actions"
          onClose={() => setBotMenuAt(undefined)}
          items={botMenu(
            menuBot,
            floor.projects.find((p) => p.bot === menuBot.id),
            { chat: chatWithBot, edit: openHall, setStatus: setBotStatus, askClose },
          )}
        />
      )}
      {projects.closing && closingProject && <CloseConfirm project={closingProject} onClose={() => projects.setClosing(undefined)} onGo={() => void projects.closeProject(closingProject.id)} />}
      {palette && (
        <CommandPalette
          items={paletteItems({
            selected,
            chatMenu: selected ? projectMenu(selected, "main", floorOpen, menuActions) : [],
            projects: floor.projects,
            bots,
            settings,
            act: {
              shutUp: (projectId) => void crew.shutUp(projectId),
              compact: (projectId) => compacting.compact(projectId),
              clear: compacting.clear,
              select,
              chatWithBot,
              newProject,
              openHall: () => openHall(),
              buildBot,
              openTrophies,
              patchSettings,
              openSettings,
            },
          })}
          onClose={() => setPalette(false)}
        />
      )}
      {modal === "settings" && (
        <SettingsDialog
          settings={settings}
          tab={settingsTab}
          reducedBySystem={systemReduced}
          onTab={setSettingsTab}
          onChange={setSettings}
          onReset={() => {
            clearSaves()
              .then(() => location.reload())
              .catch((e: unknown) => reportError("Couldn't start over", e));
          }}
          onClose={closeModal}
          updates={updates}
          working={floor.projects.filter(isBusy).length}
          bots={bots}
          onBreakRoom={() => openHall()}
          onSaveBot={saveBot}
          trophies={trophies}
          onTrophies={openTrophies}
          onPreview={previewToast}
        />
      )}
      {modal === "crew" && selected && <CrewDialog bots={bots} current={selected.team} started={!selected.fresh} onApply={(team) => crew.setCrew(selected.id, team)} onClose={closeModal} />}
      {modal === "hall" && (
        <BreakRoom
          bots={bots}
          projects={floor.projects}
          onOpenProject={(id) => {
            closeModal();
            select(id);
          }}
          editing={hallBot}
          onSave={saveBot}
          onToast={showToast}
          onChat={chatWithBot}
          onStatus={setBotStatus}
          onForget={forgetBot}
          onClose={closeModal}
        />
      )}
      {modal === "tokens" && (
        <TokensDialog
          projects={floor.projects}
          stats={score.stats}
          onOpenHelper={(projectId, helperId) => {
            closeModal();
            openHelper(projectId, helperId);
          }}
          onClose={closeModal}
        />
      )}
    </div>
  );
}
