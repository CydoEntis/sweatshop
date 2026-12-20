import { open as openDialog, save as saveDialog } from "@tauri-apps/plugin-dialog";
import { homeDir } from "@tauri-apps/api/path";
import { useCallback, useEffect, useMemo, useReducer, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { Chat } from "../features/chat/Chat";
import { Composer, type Btw, type Outgoing } from "../features/composer/Composer";
import { ContextMenu, type MenuAt, type MenuEntry } from "../shared/ui/ContextMenu";
import { Confirm, TokensDialog } from "../shared/ui/Dialogs";
import { PERMISSIONS, SETTINGS_TABS, SettingsDialog, type SettingsTab } from "../features/settings/Settings";
import { CommandPalette } from "../features/palette/CommandPalette";
import type { PaletteItem } from "../features/palette/palette";
import { GROUP_BYS, SORT_BYS } from "../features/projects/sideView";
import { EFFECTS } from "../features/settings/LookControls";
import { FloorDrawer } from "../features/crew/FloorDrawer";
import { HelperSession } from "../features/crew/HelperSession";
import { BreakRoom } from "../features/bots/BreakRoom";
import { Alerts } from "../features/alerts/Alerts";
import { alertFor, toastKind, type Alert, type AlertKind } from "../features/alerts/notify";
import { notifyDesktop } from "../shared/desktop";
import { CrewDialog } from "../features/crew/CrewDialog";
import { useUpdates } from "../features/updates/useUpdates";
import { ACHIEVEMENTS, record, TIER_POINTS, type Achievement, type Feat } from "../features/achievements/achievements";
import { TrophiesDialog, Unlocked } from "../features/achievements/Trophies";
import { BotDefs } from "../features/bots/BotPortrait";
import { PROVIDERS } from "../shared/ui/Icons";
import { BannerWord, BonusPops, EmptyFloor, POP_STAGGER_MS, ShoutWord, type Banner, type Pops, type Shout } from "../features/rage/Overlays";
import { EFFORTS, modelLabel, modelName } from "../features/models/models";
import { Sidebar } from "../features/projects/Sidebar";
import { PaneHead, ScoreCard, TitleBar } from "../features/projects/TopBar";
import { agentSkills, botHome, downloadFile, errorText, gitChanged, gitCheckpoint, gitClone, gitInfo, gitPrepare, gitScrap, followJob, remoteOf, runForeman, scratchDir, sendFiles, stopJob } from "../shared/api";
import { burnRate, canSlip, currentShift, findHelper, projectTokens } from "../features/crew/crew";
import { foremanName, helperTag } from "../features/crew/names";
import { bossName, card, floorReducer, freshProject, isBlankDraft, isBusy, lastOrder, newId, projectLabel, recapOf, restore, runningReply, sessionTitle, shiftCount, sys } from "../features/projects/floor";
import { clock, folderName, parentFolder } from "../shared/format";
import { Fx, LOW_EFFECTS, prefersReducedMotion, RUSH_PER_KEY, rushNow } from "../features/rage/fx";
import { matches } from "../shared/keys";
import { cool, FIRE_HEAT, heatAfterOrder, keyHeat, levelForHeat, MAX_HEAT, messageLevel, messagePoints, readMessage, sendHeat, TICK_MS, VENT_AFTER_MS, VENT_TO } from "../features/rage/heat";
import { addedLines, buildPrompt, HANDOVER_PROMPT, LEVELS, MAX_SWARM, withHandover, withRecap } from "../features/rage/rage";
import { multiplier, nextStreak, orderBonuses, POINTS, STREAK_FROM, STREAK_WINDOW_MS, type Bonus } from "../features/rage/score";
import { SKILLS, type SkillId } from "../features/composer/skills";
import { blankBot, afterReply, botPreamble, NOTES_FILE, withPreamble, type Bot, type BotStatus } from "../features/bots/bots";
import { activeTeam, MAX_ROUNDS, parseAssignments, pmPreamble, reportsPrompt, taskPrompt, type Assignment, type Report, type Team } from "../features/bots/team";
import { play, type Sound } from "../shared/sound";
import { loadBots, loadFloor, loadCloneInto, loadRecent, loadProgress, loadSettings, loadStats, rememberFolder, rememberFolderOn, saveBots, saveCloneInto, saveFloor, saveProgress, saveSettings, saveStats, type Stats } from "../shared/storage";
import type { AgentSkill, BranchPlan, Machine, Order, Project, Provider, RageLevel, Reply, Settings, ToastKind, WorkEvent } from "../shared/types";
import { Welcome, type Setup } from "../features/onboarding/Welcome";
import { hints } from "../features/onboarding/hints";
import { ASK_RULES, pendingAsk } from "../features/chat/ask";
import { NO_MODS } from "../shared/types";
import { applyScale, applyTheme, applyType, THEMES } from "../features/settings/theme";

/** Streaming updates arrive many times a second; saving waits for a quiet moment. */
const SAVE_DELAY_MS = 600;
const SHOUT_MS = 1400;
const BANNER_MS = 1400;
const TOAST_MS = 2600;
const POPS_MS = 2900;
const REPORT_MS = 5000;
const COUNT_UP_MS = 750;
const FLASH_MS = 160;
const BOIL_QUAKE_MS = 650;
const BOIL_OVER_MS = 2600;
const BOIL_POPS_AT_MS = 400;
const JOLT_MS = 80;
const JUST_IN_MS = 1200;
const BOX_SHAKE_MS = [220, 220, 300, 450] as const;
const REVIEW_SLIP_MS = 1400;
const SLIP_STAGGER_MS = 260;
const AUTO_FIRE_MS = 900;
const WALKOUT_MS = 500;
const CLEAN_HOUSE_PAUSE_MS = 700;
const NEW_FOREMAN_MS = 1900;
const BURN_SAMPLES = 40;
const SHUT_UP_HEAT = SKILLS.find((s) => s.id === "shutup")?.cost ?? 12;
/** A bot's notes file inside its folder, with the folder's own separator. */
const notesFile = (home: string) => `${home}${home.includes("\\") ? "\\" : "/"}${NOTES_FILE}`;
const firstLine = (text: string) => text.trim().split("\n")[0]?.trim() ?? "";

/** Space between where the chat stops and the top of the message box. */
const CHAT_GAP = 4;
/** Alert cards shown at once. */
const MAX_ALERTS = 3;

/** Calm, Stern, Livid, UNHINGED, and boiling over. */
const MAIN_BG = [
  "var(--bg)",
  "linear-gradient(to top, #FF9F1C14, transparent 35%), var(--bg)",
  "linear-gradient(to top, #FF5A1F2E, transparent 45%), radial-gradient(ellipse 120% 70% at 50% 100%, #FF5A1F24, var(--bg) 78%)",
  "linear-gradient(to top, #FF1F3D44, transparent 55%), radial-gradient(ellipse 120% 70% at 50% 100%, #FF1F3D4D, var(--bg) 78%)",
  "linear-gradient(to top, #FF1F3D66, transparent 65%), radial-gradient(ellipse 120% 80% at 50% 100%, #FF1F3D66, var(--bg) 80%)",
] as const;
const VIGNETTE = ["none", "inset 0 0 0 1px #FF9F1C14", "inset 0 0 80px #FF5A1F26", "inset 0 0 140px #FF1F3D40", "inset 0 0 180px #FF1F3D66"] as const;
const TOP_BAR = ["3px", "4px", "6px", "8px", "8px"] as const;

type ModalId = "fire" | "clean" | "scrap" | "settings" | "tokens" | "hall" | "crew" | "trophies";
/** How long an "achievement unlocked" card stays up. */
const UNLOCK_MS = 4_500;
type FireOptions = { auto?: boolean; clean?: boolean };

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export default function App() {
  const [floor, dispatch] = useReducer(floorReducer, undefined, () => restore(loadFloor()));
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const updates = useUpdates(settings.updateChannel);
  const [progress, setProgress] = useState(loadProgress);
  const progressRef = useRef(progress);
  /** Earned achievements waiting for their card, oldest first. */
  const [unlocks, setUnlocks] = useState<Achievement[]>([]);
  const [stats, setStats] = useState<Stats>(loadStats);
  const [recent, setRecent] = useState<string[]>(loadRecent);
  /** Where new clones go: the boss's pick, else beside their latest project, else their home folder. */
  const [cloneInto, setCloneInto] = useState(() => loadCloneInto() ?? (loadRecent()[0] ? parentFolder(loadRecent()[0]!) : ""));
  /** Projects with a clone running, and what is being cloned. */
  const [cloning, setCloning] = useState<Record<string, string>>({});
  const [heats, setHeats] = useState<Record<string, number>>({});
  const [now, setNow] = useState(Date.now);
  const [modal, setModal] = useState<ModalId>();
  const [bots, setBots] = useState<Bot[]>(loadBots);
  const botsRef = useRef(bots);
  botsRef.current = bots;
  useEffect(() => saveBots(bots), [bots]);
  /** The project waiting on "Close it?". */
  const [closing, setClosing] = useState<string>();
  /** The project whose name is being edited in the sidebar. */
  const [renaming, setRenaming] = useState<string>();
  const [palette, setPalette] = useState(false);
  /** Words put into the message box from the chat: a quote, or an order to change and resend. */
  const [insert, setInsert] = useState<{ n: number; text: string; mode: "quote" | "edit" }>();
  const toBox = useCallback((text: string, mode: "quote" | "edit") => setInsert((i) => ({ n: (i?.n ?? 0) + 1, text, mode })), []);
  /** A question put away with Escape, by project: the reply it came in. */
  const [askAway, setAskAway] = useState<Record<string, string>>({});
  /** The open right-click menu: on a project in the sidebar, or anywhere in the main pane. */
  const [menu, setMenu] = useState<{ projectId: string; at: MenuAt; where: "side" | "main"; copy?: string }>();
  const closeMenu = useCallback(() => setMenu(undefined), []);
  const [botMenu, setBotMenu] = useState<{ botId: string; at: MenuAt }>();
  /** The bot the Break Room opens on, in its builder. */
  const [hallBot, setHallBot] = useState<Bot>();
  const openHall = useCallback((bot?: Bot) => {
    setHallBot(bot);
    setModal("hall");
  }, []);
  const [floorOpen, setFloorOpen] = useState(false);
  const [session, setSession] = useState<{ projectId: string; helperId: string }>();
  const [shout, setShout] = useState<Shout>();
  const [banner, setBanner] = useState<Banner>();
  const [pops, setPops] = useState<Pops>();
  const [flash, setFlash] = useState(false);
  const [quaking, setQuaking] = useState(false);
  const [boxShake, setBoxShake] = useState("");
  const [jolt, setJolt] = useState("");
  const [toast, setToast] = useState<string>();
  const [alerts, setAlerts] = useState<Alert[]>([]);
  /** Projects and bot chats that finished or need the boss since they last looked at them. */
  const [unread, setUnread] = useState<Record<string, AlertKind>>({});
  const windowFocused = useRef(typeof document === "undefined" || document.hasFocus());
  const [shown, setShown] = useState(stats.score);
  const [bump, setBump] = useState(0);
  const [reportUntil, setReportUntil] = useState<Record<string, number>>({});
  const [busyFiring, setBusyFiring] = useState<Record<string, boolean>>({});
  const [stopping, setStopping] = useState<Record<string, boolean>>({});
  const [justIn, setJustIn] = useState<string>();
  const [boiling, setBoiling] = useState(false);
  const [systemReduced, setSystemReduced] = useState(prefersReducedMotion);
  /** Effects off: the system asks for reduced motion, or the boss turned them off in Settings. */
  const reduced = systemReduced || settings.effects === "off";
  const [settingsTab, setSettingsTab] = useState<SettingsTab>("general");
  const [burnHistory, setBurnHistory] = useState<number[]>([]);
  const [composerHeight, setComposerHeight] = useState(0);

  const floorRef = useRef(floor);
  floorRef.current = floor;
  const statsRef = useRef(stats);
  statsRef.current = stats;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const heatRef = useRef<Record<string, number>>({});
  const boilingRef = useRef(false);
  const lastTyped = useRef(0);
  /** The last key press, and `rush`: how long the boss has been rage typing, 0 to 1. It builds
   *  with every angry key and drains once they stop, so the fire grows gradually. */
  const typing = useRef({ at: 0, angry: false, rush: 0 });
  const runs = useRef(new Map<string, Promise<unknown>>());
  /** Team bots' own jobs, by job id (`<reply id>:<bot id>`). */
  const teamJobs = useRef(new Map<string, Promise<unknown>>());
  /** Team replies the boss stopped, so no new round starts. */
  const stoppedTeams = useRef(new Set<string>());

  /** Stops whatever runs a reply: the foreman or PM, and on a team every bot still on a task. */
  const stopReply = useCallback(async (replyId: string) => {
    const bots = [...teamJobs.current.keys()].filter((id) => id.startsWith(`${replyId}:`));
    if (bots.length) stoppedTeams.current.add(replyId);
    await Promise.all([stopJob(replyId), ...bots.map((id) => stopJob(id))]);
    await runs.current.get(replyId);
  }, []);
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const rootRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const scoreRef = useRef<HTMLSpanElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fxRef = useRef<Fx | null>(null);
  const countRaf = useRef(0);
  const shownRef = useRef(shown);
  shownRef.current = shown;

  const latest = useCallback((id: string) => floorRef.current.projects.find((p) => p.id === id), []);
  const selected = floor.projects.find((p) => p.id === floor.selectedId);
  const heat = selected ? heats[selected.id] ?? 0 : 0;
  const level: RageLevel = boiling ? 3 : levelForHeat(heat);
  const stage = boiling ? 4 : level;
  const accent = LEVELS[level].color;

  /** One timer per kind of effect: a new shout replaces the last one's timer. */
  const later = useCallback((key: string, ms: number, fn: () => void) => {
    clearTimeout(timers.current.get(key));
    timers.current.set(key, setTimeout(fn, ms));
  }, []);

  const sfx = useCallback((sound: Sound) => {
    if (settingsRef.current.sound) play(sound);
  }, []);

  // Saved at most every SAVE_DELAY_MS but never put off: while an order streams, the floor changes
  // constantly, and a window closed mid-order must have saved it so it can follow the order again.
  const saveTimer = useRef<number>(undefined);
  useEffect(() => {
    if (saveTimer.current !== undefined) return;
    saveTimer.current = window.setTimeout(() => {
      saveTimer.current = undefined;
      saveFloor(floorRef.current);
    }, SAVE_DELAY_MS);
  }, [floor]);
  useEffect(() => {
    const now = () => saveFloor(floorRef.current);
    window.addEventListener("pagehide", now);
    return () => window.removeEventListener("pagehide", now);
  }, []);
  useEffect(() => saveSettings(settings), [settings]);
  useEffect(() => applyTheme(settings.theme), [settings.theme]);
  useEffect(() => applyScale(settings.uiScale), [settings.uiScale]);
  useEffect(() => applyType(settings.font, settings.chatSize), [settings.font, settings.chatSize]);
  useEffect(() => saveStats(stats), [stats]);
  useEffect(() => saveProgress(progress), [progress]);
  // One card at a time; the next drops in when this one goes.
  useEffect(() => {
    if (!unlocks.length) return;
    const t = window.setTimeout(() => setUnlocks((q) => q.slice(1)), UNLOCK_MS);
    return () => window.clearTimeout(t);
  }, [unlocks]);

  useEffect(() => {
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    const change = () => setSystemReduced(media.matches);
    media.addEventListener("change", change);
    return () => media.removeEventListener("change", change);
  }, []);

  // The fire: one canvas, not running at all when motion is reduced.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || reduced) return;
    const fx = new Fx(canvas, {
      heat: () => {
        const id = floorRef.current.selectedId;
        return id ? heatRef.current[id] ?? 0 : 0;
      },
      box: () => {
        const box = boxRef.current?.getBoundingClientRect();
        const root = rootRef.current?.getBoundingClientRect();
        if (!box || !root || !box.width) return null;
        return { x: box.left - root.left, y: box.top - root.top, w: box.width, h: box.height };
      },
      typing: () => rushNow(typing.current, Date.now()),
      intensity: () => (settingsRef.current.effects === "low" ? LOW_EFFECTS : 1),
    });
    fxRef.current = fx;
    fx.start();
    return () => {
      fx.stop();
      fxRef.current = null;
    };
  }, [reduced]);

  // The message box grows with the helpers bar and the draft; the chat keeps its last line above it.
  useEffect(() => {
    const zone = boxRef.current?.closest(".composer-zone");
    if (!zone) return;
    const watch = new ResizeObserver(() => setComposerHeight(zone.getBoundingClientRect().height));
    watch.observe(zone);
    return () => watch.disconnect();
  }, [floor.selectedId, floor.projects.length]);

  const countTo = useCallback(
    (to: number) => {
      cancelAnimationFrame(countRaf.current);
      if (reduced) return setShown(to);
      const from = shownRef.current;
      const start = performance.now();
      const step = (t: number) => {
        const k = Math.min(1, (t - start) / COUNT_UP_MS);
        setShown(from + (to - from) * (1 - Math.pow(1 - k, 3)));
        if (k < 1) countRaf.current = requestAnimationFrame(step);
      };
      countRaf.current = requestAnimationFrame(step);
    },
    [reduced],
  );

  const land = useCallback(() => {
    setBump((b) => b + 1);
    countTo(statsRef.current.score);
  }, [countTo]);

  const showToast = useCallback(
    (text: string) => {
      setToast(text);
      later("toast", TOAST_MS, () => setToast(undefined));
    },
    [later],
  );

  const dismissAlert = useCallback((id: string) => setAlerts((all) => all.filter((a) => a.id !== id)), []);
  /** Shows a card, replacing an older one for the same project, for as long as the boss picked. */
  const pushAlert = useCallback(
    (alert: Alert) => {
      setAlerts((all) => [alert, ...all.filter((a) => a.projectId !== alert.projectId)].slice(0, MAX_ALERTS));
      const secs = settingsRef.current.notify.staySecs;
      if (secs > 0) later(`alert-${alert.id}`, secs * 1000, () => dismissAlert(alert.id));
    },
    [dismissAlert, later],
  );
  /** A sample card of one kind, from Settings → Notifications. */
  const previewAlert = useCallback(
    (kind: ToastKind) => {
      if (kind === "achievement") return setUnlocks((q) => [...q, ACHIEVEMENTS[0]!]);
      const bot = botsRef.current.find((b) => b.status !== "fired");
      const sample: Record<Exclude<ToastKind, "achievement">, Omit<Alert, "id" | "projectId">> = {
        needs: { kind: "needs", title: "api-server needs you", body: "2 helpers failed. The tests still don't pass." },
        done: { kind: "done", title: "roblox-extraction is done", body: "Fixed the export. 4 files changed, tests pass." },
        bot: { kind: "bot", title: `${bot?.name ?? "The Intern"} replied`, body: "Done!! Also I renamed main to main2, hope that's ok", look: bot?.look },
      };
      pushAlert({ ...sample[kind], id: newId("al"), projectId: `preview-${kind}` });
    },
    [pushAlert],
  );
  const markRead = useCallback((projectId: string) => setUnread((all) => {
    if (!(projectId in all)) return all;
    const { [projectId]: _seen, ...rest } = all;
    return rest;
  }), []);
  useEffect(() => {
    if (floor.selectedId) markRead(floor.selectedId);
  }, [floor.selectedId, markRead]);
  useEffect(() => {
    const on = () => {
      windowFocused.current = true;
      if (floorRef.current.selectedId) markRead(floorRef.current.selectedId);
    };
    const off = () => {
      windowFocused.current = false;
    };
    window.addEventListener("focus", on);
    window.addEventListener("blur", off);
    return () => {
      window.removeEventListener("focus", on);
      window.removeEventListener("blur", off);
    };
  }, [markRead]);

  /** Tells the boss an order ended, unless they're looking right at it. */
  const notifyEnd = useCallback(
    (projectId: string, replyId: string) => {
      const p = latest(projectId);
      const reply = p?.messages.find((m): m is Reply => m.kind === "reply" && m.id === replyId);
      const alert = p && reply && alertFor(p, reply, newId("al"));
      // This very chat is on screen: the reply lands in front of the boss, so no toast, sound or
      // unread mark. Focus isn't the test: Windows often reports the window unfocused after a
      // drag or a click on the title bar, while the boss is plainly looking at it.
      const looking = floorRef.current.selectedId === projectId && document.visibilityState === "visible";
      if (!alert || looking) return;
      setUnread((all) => ({ ...all, [projectId]: alert.kind }));
      const how = settingsRef.current.notify;
      if (!how.kinds[toastKind(alert.kind)]) return;
      if (p.bot) alert.look = botsRef.current.find((b) => b.id === p.bot)?.look;
      if (how.sound) play("ding");
      if (how.inApp) pushAlert(alert);
      if (how.desktop && !windowFocused.current) void notifyDesktop(alert.title, alert.body).catch((e: unknown) => showToast(`Couldn't show a notification: ${errorText(e)}`));
    },
    [later, latest, pushAlert, showToast],
  );

  // Copy on select, like a terminal: letting go of a drag (or a double click) over chat text copies it.
  // Text being typed is left alone, and the same selection is only copied once.
  useEffect(() => {
    if (!settings.copyOnSelect) return;
    let last = "";
    const onUp = (e: MouseEvent) => {
      if (e.button !== 0) return;
      const target = e.target instanceof Element ? e.target : null;
      if (target?.closest("textarea, input, [contenteditable], button, [role=menu], .md-pre-head")) return;
      const text = window.getSelection()?.toString() ?? "";
      if (!text.trim() || text === last) return;
      last = text;
      navigator.clipboard.writeText(text).then(
        () => showToast(`Copied ${text.length} character${text.length === 1 ? "" : "s"}`),
        (err: unknown) => showToast(`Couldn't copy: ${errorText(err)}`),
      );
    };
    const onDown = () => {
      last = "";
    };
    document.addEventListener("mouseup", onUp);
    document.addEventListener("mousedown", onDown);
    return () => {
      document.removeEventListener("mouseup", onUp);
      document.removeEventListener("mousedown", onDown);
    };
  }, [settings.copyOnSelect, showToast]);

  const shoutWord = useCallback(
    (text: string, color: string, boxed = true, size?: number) => {
      setShout((s) => ({ n: (s?.n ?? 0) + 1, text, color, boxed, size }));
      later("shout", SHOUT_MS, () => setShout(undefined));
      sfx("stamp");
    },
    [later, sfx],
  );

  const bannerWord = useCallback(
    (text: string, sub: string) => {
      setBanner((b) => ({ n: (b?.n ?? 0) + 1, text, sub }));
      later("banner", BANNER_MS, () => setBanner(undefined));
      sfx("ding");
    },
    [later, sfx],
  );

  const quakeBox = useCallback(
    (lv: RageLevel) => {
      if (!settingsRef.current.shake) return;
      setBoxShake(`s${Math.max(1, lv)}`);
      later("boxShake", BOX_SHAKE_MS[lv], () => setBoxShake(""));
    },
    [later],
  );

  const quakeAll = useCallback(() => {
    if (!settingsRef.current.shake) return;
    setQuaking(true);
    later("quake", BOIL_QUAKE_MS, () => setQuaking(false));
  }, [later]);

  const flashOnce = useCallback(() => {
    if (reduced) return;
    setFlash(true);
    later("flash", FLASH_MS, () => setFlash(false));
  }, [later, reduced]);

  /** Bonuses pop up one by one; then the total flies into the score and lands there. */
  const award = useCallback(
    (items: Bonus[], mult = 1, fly = false) => {
      if (!items.length) return;
      const total = items.reduce((s, b) => s + b.points, 0) * mult;
      setPops((p) => ({ n: (p?.n ?? 0) + 1, items, mult, total }));
      later("pops", POPS_MS, () => setPops(undefined));
      setStats((s) => ({ ...s, score: s.score + total }));
      const fx = fxRef.current;
      const box = boxRef.current?.getBoundingClientRect();
      const score = scoreRef.current?.getBoundingClientRect();
      const root = rootRef.current?.getBoundingClientRect();
      if (fly && fx?.running && box && score && root) {
        const color = LEVELS[levelForHeat(heatRef.current[floorRef.current.selectedId ?? ""] ?? 0)].color;
        setTimeout(
          () =>
            fx.fly(
              `+${total.toLocaleString("en-US")}`,
              color,
              { x: box.right - root.left - 90, y: box.top - root.top - 20 },
              { x: score.left - root.left + score.width / 2, y: score.top - root.top + score.height / 2 },
              land,
            ),
          items.length * POP_STAGGER_MS + 350,
        );
      } else setTimeout(land, 0);
    },
    [land, later],
  );

  const awardRef = useRef(award);
  awardRef.current = award;
  /** Counts something the boss did toward achievements, and celebrates any just earned. */
  const feat = useCallback(
    (e: Feat) => {
      const r = record(progressRef.current, e);
      progressRef.current = r.progress;
      setProgress(r.progress);
      if (!r.earned.length) return;
      setUnlocks((q) => [...q, ...r.earned]);
      sfx("trophy");
      awardRef.current(r.earned.map((a) => ({ label: a.name, points: TIER_POINTS[a.tier] })));
    },
    // Stable, so the many callbacks that count things don't need it in their dependencies.
    [sfx],
  );

  const openTrophies = useCallback(() => {
    setModal("trophies");
    feat({ type: "opened" });
    // The list shows what was earned, so no card drops in over it.
    setUnlocks([]);
  }, [feat]);

  // The score and the tokens burned are read from the totals, whatever changed them.
  useEffect(() => feat({ type: "score", score: stats.score }), [feat, stats.score]);

  /** A finished shift: its crew and how many failed, at the level the order was sent at. */
  const shiftFeat = useCallback(
    (projectId: string, replyId: string) => {
      const p = latest(projectId);
      const at = p?.messages.findIndex((m) => m.id === replyId) ?? -1;
      const reply = p?.messages[at];
      if (!p || !reply || reply.kind !== "reply" || reply.handover || !reply.crew.length) return;
      const order = p.messages.slice(0, at).findLast((m) => m.kind === "order");
      const level = order?.kind === "order" ? order.level : 0;
      feat({ type: "shiftDone", helpers: reply.crew.length, failed: reply.crew.filter((h) => h.status === "failed").length, level });
    },
    [feat, latest],
  );

  const setHeat = useCallback((projectId: string, value: number) => {
    heatRef.current = { ...heatRef.current, [projectId]: value };
    setHeats(heatRef.current);
  }, []);

  const boil = useCallback(
    (projectId: string) => {
      if (boilingRef.current) return;
      boilingRef.current = true;
      setBoiling(true);
      setHeat(projectId, MAX_HEAT);
      flashOnce();
      quakeAll();
      shoutWord("BOILING POINT", "#FF1F3D");
      sfx("boil");
      const box = boxRef.current?.getBoundingClientRect();
      const root = rootRef.current?.getBoundingClientRect();
      if (box && root) fxRef.current?.steam({ x: box.left - root.left, y: box.top - root.top, w: box.width, h: box.height });
      setStats((s) => ({ ...s, boils: s.boils + 1 }));
      feat({ type: "boil" });
      setTimeout(() => award([{ label: "Boiling point", points: POINTS.boil }]), BOIL_POPS_AT_MS);
      setTimeout(() => setHeat(projectId, VENT_TO), VENT_AFTER_MS);
      setTimeout(() => {
        boilingRef.current = false;
        setBoiling(false);
      }, BOIL_OVER_MS);
    },
    [award, flashOnce, quakeAll, setHeat, sfx, shoutWord],
  );

  const addHeat = useCallback(
    (projectId: string, amount: number) => {
      lastTyped.current = Date.now();
      if (boilingRef.current) return;
      const next = Math.min(MAX_HEAT, (heatRef.current[projectId] ?? 0) + amount);
      if (next >= MAX_HEAT) boil(projectId);
      else setHeat(projectId, next);
    },
    [boil, setHeat],
  );

  // The clock: heat cools, streaks run out, the crew's burn is sampled.
  useEffect(() => {
    const timer = setInterval(() => {
      const t = Date.now();
      setNow(t);
      const cooled: Record<string, number> = {};
      let changed = false;
      for (const [id, value] of Object.entries(heatRef.current)) {
        const typedHere = id === floorRef.current.selectedId ? lastTyped.current : 0;
        const next = boilingRef.current ? value : cool(value, t, typedHere);
        cooled[id] = next;
        changed ||= next !== value;
      }
      if (changed) {
        heatRef.current = cooled;
        setHeats(cooled);
      }
      const s = statsRef.current;
      if (s.streak > 0 && s.lastReplyAt && t - s.lastReplyAt > STREAK_WINDOW_MS) {
        if (s.streak >= 2) showToast("Streak lost. Rage faster next time.");
        setStats((x) => ({ ...x, streak: 0, lastReplyAt: 0 }));
      }
      const p = floorRef.current.projects.find((x) => x.id === floorRef.current.selectedId);
      const shift = p && currentShift(p);
      const burn = shift ? shift.crew.reduce((sum, h) => sum + burnRate(h, t), 0) : 0;
      setBurnHistory((b) => [...b.slice(-(BURN_SAMPLES - 1)), burn]);
    }, TICK_MS);
    return () => clearInterval(timer);
  }, [showToast]);

  // ——— Projects ———

  /** A new project whose foreman starts as `agent`. */
  const addProject = useCallback((agent: Provider) => {
    // An untouched draft is already waiting: go to it instead of stacking up empty ones.
    const blank = floorRef.current.projects.find(isBlankDraft);
    if (blank) {
      dispatch({ type: "select", projectId: blank.id });
      setFloorOpen(false);
      return;
    }
    const p = freshProject(agent);
    dispatch({ type: "add", project: p });
    feat({ type: "project" });
    setFloorOpen(false);
    setJustIn(p.id);
    later("justIn", JUST_IN_MS, () => setJustIn(undefined));
  }, [later]);
  const newProject = useCallback(() => addProject(settingsRef.current.agent), [addProject]);

  const patch = useCallback((projectId: string, change: Partial<Project>) => dispatch({ type: "patch", projectId, patch: change }), []);

  const rename = useCallback(
    (projectId: string, name: string) => {
      setRenaming(undefined);
      if (name) patch(projectId, { name, renamed: true });
    },
    [patch],
  );

  /**
   * A model from the foreman's own agent just changes the model. One from the other agent switches
   * the foreman over: the chat stays, and since the new agent can't see the old one's memory, it
   * gets Sweatshop's recap of the chat with the next order.
   */
  const switchAgent = useCallback(
    (projectId: string, provider: Provider, model: string) => {
      const p = latest(projectId);
      if (!p) return;
      if (provider === p.provider || p.fresh || !p.foreman) return patch(projectId, { provider, model });
      if (isBusy(p)) return;
      const recap = recapOf(p.messages);
      patch(projectId, { provider, model });
      dispatch({ type: "foreman", projectId, foreman: { ...p.foreman, sessionId: undefined, handover: recap || undefined, handoverPending: Boolean(recap), recap: true, asks: false } });
      const name = modelName({ ...p, provider, model });
      dispatch({
        type: "say",
        projectId,
        message: sys(`${bossName(p, true)} switched to ${PROVIDERS[provider].label} · ${name}.${recap ? " They get a recap of this chat with your next order." : ""}`),
      });
    },
    [patch, latest],
  );

  // ——— The agent's own skills, and side questions ———

  /** Skills by agent, machine and folder: each agent is asked once per place. */
  const [skillLists, setSkillLists] = useState<Record<string, { skills: AgentSkill[]; error?: string; loading?: boolean }>>({});
  const skillPlace = (p: Project) => {
    const folder = p.noProject || !p.root ? cloneInto : p.folder || p.root;
    return { folder, key: `${p.provider}|${p.machine?.id ?? ""}|${folder}` };
  };
  const skillsFor = (p: Project) => {
    const place = skillPlace(p);
    return skillLists[place.key] ?? { skills: [], loading: Boolean(place.folder) };
  };
  const selectedPlace = selected && skillPlace(selected);
  useEffect(() => {
    if (!selected || !selectedPlace?.folder || skillLists[selectedPlace.key]) return;
    const { key, folder } = selectedPlace;
    setSkillLists((all) => ({ ...all, [key]: { skills: [], loading: true } }));
    agentSkills(selected.provider, folder, remoteOf(selected.machine)).then(
      (skills) => setSkillLists((all) => ({ ...all, [key]: { skills } })),
      (e: unknown) => setSkillLists((all) => ({ ...all, [key]: { skills: [], error: errorText(e) } })),
    );
  }, [selectedPlace?.key]); // a new place is the only reason to ask again

  const [btws, setBtws] = useState<Record<string, Btw>>({});
  const patchBtw = (projectId: string, id: string, change: (b: Btw) => Btw) =>
    setBtws((all) => {
      const b = all[projectId];
      return b && b.id === id ? { ...all, [projectId]: change(b) } : all;
    });

  /** A side question: a no-tools copy of the foreman's session answers it; the chat never sees it. */
  const askBtw = useCallback(
    async (projectId: string, question: string) => {
      const p = latest(projectId);
      if (!p?.foreman || p.fresh || !p.folder) return showToast("Send your first order, then /btw can ask about it.");
      const old = btws[projectId];
      if (old && !old.done) await stopJob(old.id).catch(() => false);
      const id = newId("btw");
      setBtws((all) => ({ ...all, [projectId]: { id, question, answer: "", done: false } }));
      feat({ type: "btw" });
      // Without a session yet (a Codex thread starts with the first order), the chat itself is the context.
      const recap = p.foreman.sessionId ? "" : recapOf(p.messages);
      const prompt = `${recap ? `${recap}\n\n---\n\n` : ""}A quick side question from the boss. Answer it briefly from what you already know. Don't start any work, and don't mention this note.\n\n${question}`;
      await runForeman(
        p.provider,
        {
          jobId: id,
          folder: p.folder,
          prompt,
          sessionId: p.foreman.sessionId,
          model: p.model || undefined,
          effort: p.effort,
          permissionMode: settingsRef.current.permissionMode,
          images: [],
          machine: remoteOf(p.machine),
          side: true,
        },
        (event) => {
          if (event.type === "text") patchBtw(projectId, id, (b) => ({ ...b, answer: b.answer + event.text }));
          else if (event.type === "paragraph") patchBtw(projectId, id, (b) => (b.answer && !b.answer.endsWith("\n\n") ? { ...b, answer: `${b.answer}\n\n` } : b));
          else if (event.type === "error") patchBtw(projectId, id, (b) => ({ ...b, error: b.error ? `${b.error}\n${event.message}` : event.message }));
        },
      ).catch((e: unknown) => patchBtw(projectId, id, (b) => ({ ...b, error: errorText(e) })));
      patchBtw(projectId, id, (b) => ({ ...b, done: true }));
    },
    [btws, latest, showToast],
  );

  const closeBtw = useCallback(
    (projectId: string) => {
      const b = btws[projectId];
      if (b && !b.done) void stopJob(b.id).catch(() => false);
      setBtws((all) => {
        const { [projectId]: _gone, ...rest } = all;
        return rest;
      });
    },
    [btws],
  );

  /** Puts a bot team on a project, or takes it back to the standard crew; a started project's new crew gets a recap. */
  const setCrew = useCallback(
    (projectId: string, team: Team | undefined) => {
      setModal(undefined);
      const p = latest(projectId);
      if (!p?.foreman) return;
      if (isBusy(p)) return showToast("Wait for this order to finish, then change the crew.");
      const pm = team ? botsRef.current.find((b) => b.id === team.pm) : undefined;
      if (team && !pm) return;
      const badge = pm ? pm.name : p.team ? foremanName([p.foreman.badge, ...p.fired]) : p.foreman.badge;
      patch(projectId, { team, teamSessions: team ? p.teamSessions : undefined, ...(pm ? { provider: pm.provider, model: pm.model, effort: pm.effort } : {}) });
      if (p.fresh) return dispatch({ type: "foreman", projectId, foreman: { ...p.foreman, badge } });
      const recap = recapOf(p.messages);
      dispatch({ type: "foreman", projectId, foreman: { ...p.foreman, badge, sessionId: undefined, handover: recap || undefined, handoverPending: Boolean(recap), recap: true, shouts: 0, asks: false } });
      const names = team ? team.bots.map((id) => botsRef.current.find((b) => b.id === id)?.name).filter(Boolean).join(", ") : "";
      const line = pm ? `${pm.name} is PM now, with ${names}.` : "Back to the standard crew.";
      dispatch({ type: "say", projectId, message: sys(`${line}${recap ? " They get a recap of this chat with your next order." : ""}`) });
    },
    [latest, patch, showToast],
  );

  const closeProject = useCallback(
    async (projectId: string) => {
      setClosing(undefined);
      const p = latest(projectId);
      const running = p && runningReply(p);
      if (running) {
        try {
          await stopReply(running.id);
        } catch (e) {
          return showToast(`Couldn't stop the foreman, so the project stays open: ${errorText(e)}`);
        }
      }
      if (session?.projectId === projectId) setSession(undefined);
      dispatch({ type: "remove", projectId });
    },
    [latest, session, showToast, stopReply],
  );

  const askClose = useCallback(
    (projectId: string) => {
      const p = latest(projectId);
      if (p && (isBusy(p) || p.messages.length > 0)) setClosing(projectId);
      else void closeProject(projectId);
    },
    [closeProject, latest],
  );

  const addChat = useCallback((agent: Provider) => {
    const p: Project = { ...freshProject(agent), noProject: true, name: "scratch chat" };
    dispatch({ type: "add", project: p });
    setFloorOpen(false);
  }, []);
  const startChat = useCallback(() => addChat(settingsRef.current.agent), [addChat]);

  /** The setup is done: it ends on the empty floor, with nothing opened. */
  const finishWelcome = useCallback(({ agent, bot }: Setup) => {
    setSettings((s) => ({ ...s, agent, onboarded: true }));
    if (bot) {
      feat({ type: "bot", what: "built" });
      setBots((all) => [...all, bot]);
    }
    dispatch({ type: "select", projectId: undefined });
  }, [feat]);
  useEffect(() => {
    hints.setPaused(!settings.onboarded);
  }, [settings.onboarded]);

  // ——— Bots ———

  /** Opens the chat with a bot, starting one the first time. */
  const chatWithBot = useCallback((botId: string) => {
    const bot = botsRef.current.find((b) => b.id === botId);
    if (!bot) return;
    const open = floorRef.current.projects.find((p) => p.bot === botId);
    if (open) dispatch({ type: "select", projectId: open.id });
    else {
      const fresh = freshProject();
      dispatch({
        type: "add",
        project: { ...fresh, bot: bot.id, name: bot.name, provider: bot.provider, model: bot.model, effort: bot.effort, foreman: fresh.foreman ? { ...fresh.foreman, badge: bot.name } : fresh.foreman },
      });
    }
    setModal(undefined);
    setFloorOpen(false);
  }, []);

  const saveBot = useCallback((bot: Bot) => {
    if (!botsRef.current.some((b) => b.id === bot.id)) feat({ type: "bot", what: "built" });
    setBots((all) => (all.some((b) => b.id === bot.id) ? all.map((b) => (b.id === bot.id ? bot : b)) : [...all, bot]));
    // An open chat shows the bot's new name; the personality reaches the agent in its next session.
    floorRef.current.projects.filter((p) => p.bot === bot.id).forEach((p) => dispatch({ type: "patch", projectId: p.id, patch: { name: bot.name } }));
  }, []);

  const setBotStatus = useCallback(
    (botId: string, status: BotStatus) => {
      const bot = botsRef.current.find((b) => b.id === botId);
      if (!bot || bot.status === status) return;
      setBots((all) => all.map((b) => (b.id === botId ? { ...b, status, record: status === "fired" ? { ...b.record, fired: b.record.fired + 1 } : b.record } : b)));
      if (status === "fired") feat({ type: "bot", what: "fired" });
      else if (bot.status === "fired") feat({ type: "bot", what: "rehired" });
      if (status === "fired") {
        shoutWord("FIRED", "#FF1F3D");
        sfx("stamp");
        showToast(`${bot.name}: "${bot.lines.fired}"`);
      } else if (bot.status === "fired") showToast(`${bot.name}: "${bot.lines.rehired}"`);
      else if (status === "bench") showToast(`${bot.name}: "${bot.lines.hired}"`);
    },
    [feat, sfx, shoutWord, showToast],
  );

  const forgetBot = useCallback(
    (botId: string) => {
      const bot = botsRef.current.find((b) => b.id === botId);
      setBots((all) => all.filter((b) => b.id !== botId));
      if (bot) showToast(`${bot.name} is gone for good. Their old chats stay readable.`);
    },
    [showToast],
  );

  const pickFolder = useCallback(
    async (projectId: string, path: string, machine?: Machine) => {
      try {
        const info = await gitInfo(path, remoteOf(machine));
        patch(projectId, {
          root: path,
          folder: path,
          machine,
          ...(latest(projectId)?.renamed ? {} : { name: folderName(path) }),
          noProject: false,
          isRepo: info.isRepo,
          currentBranch: info.branch ?? undefined,
          branches: info.branches,
          branch: { mode: "stay", branch: "", pull: false, worktree: false },
        });
        if (machine) rememberFolderOn(machine.id, path);
        else {
          rememberFolder(path);
          setRecent(loadRecent());
        }
      } catch (e) {
        showToast(errorText(e));
      }
    },
    [latest, patch, showToast],
  );

  const browse = useCallback(
    async (projectId: string) => {
      try {
        const folder = await openDialog({ directory: true, title: "Which project does the foreman run?" });
        if (typeof folder === "string") await pickFolder(projectId, folder);
      } catch (e) {
        showToast(errorText(e));
      }
    },
    [pickFolder, showToast],
  );

  useEffect(() => {
    if (cloneInto) return;
    homeDir().then(setCloneInto, (e: unknown) => showToast(`Couldn't find your home folder: ${errorText(e)}`));
  }, [cloneInto, showToast]);

  const pickCloneInto = useCallback(async () => {
    try {
      const folder = await openDialog({ directory: true, title: "Where should new clones go?", defaultPath: cloneInto || undefined });
      if (typeof folder !== "string") return;
      saveCloneInto(folder);
      setCloneInto(folder);
    } catch (e) {
      showToast(errorText(e));
    }
  }, [cloneInto, showToast]);

  const cloneRepo = useCallback(
    async (projectId: string, source: string, machine?: Machine, into?: string) => {
      const parent = machine ? into : cloneInto;
      if (!parent) return showToast("Pick where clones go first.");
      setCloning((c) => ({ ...c, [projectId]: source }));
      try {
        const cloned = await gitClone(source, parent, remoteOf(machine));
        if (cloned.already) showToast(`${cloned.path} was already cloned, so it opened as it is.`);
        if (latest(projectId)) await pickFolder(projectId, cloned.path, machine);
      } catch (e) {
        showToast(errorText(e));
      } finally {
        setCloning(({ [projectId]: _, ...rest }) => rest);
      }
    },
    [cloneInto, latest, pickFolder, showToast],
  );

  // ——— Orders ———

  const fireRef = useRef<(projectId: string, opts?: FireOptions) => Promise<void>>(async () => undefined);

  /** Lists what a finished order changed, so the boss can see it and copy files home. */
  const listChanged = useCallback(
    async (projectId: string, replyId: string, folder: string, checkpoint: string) => {
      const p = latest(projectId);
      if (!p) return;
      try {
        const changed = await gitChanged(folder, checkpoint, remoteOf(p.machine));
        if (changed.files.length) dispatch({ type: "changed", projectId, replyId, changed: { ...changed, before: checkpoint } });
      } catch {
        // Only a convenience: the chat already shows what the crew did.
      }
    },
    [latest],
  );

  /** Runs one order to the end and returns what the foreman said. */
  /**
   * One bot from a team on its task, shown as a helper on the PM's reply. Its own stream is folded
   * into helper events: what it says becomes its log, its tool calls its steps, its last words the
   * report the PM gets back.
   */
  const runTeamBot = useCallback(
    async (projectId: string, reply: Reply, folder: string, task: Assignment, pmName: string, round: number): Promise<Report> => {
      const p = latest(projectId);
      const { bot } = task;
      const helperId = `${bot.id}-r${round}`;
      const jobId = `${reply.id}:${bot.id}`;
      const send = (event: WorkEvent) => dispatch({ type: "event", projectId, replyId: reply.id, event, now: Date.now() });
      send({ type: "hire", id: helperId, task: firstLine(task.task), badge: bot.name, look: bot.look });
      if (floorRef.current.selectedId === projectId) sfx("clock");
      const sessionId = p?.teamSessions?.[bot.id];
      // Notes live on this computer, so a bot working on another machine goes without them.
      const notes = !sessionId && !p?.machine ? await botHome(bot.id).then((home) => notesFile(home), () => undefined) : undefined;
      let words = "";
      let paragraph = "";
      let tokens = 0;
      let step = 0;
      let failed: string | undefined;
      let stopped = false;
      const closeStep = () => {
        if (step) send({ type: "crewStepDone", id: helperId, callId: `s${step}`, output: null, failed: false });
      };
      const onEvent = (event: WorkEvent) => {
        switch (event.type) {
          case "text":
            words += event.text;
            paragraph += event.text;
            break;
          case "paragraph":
            if (paragraph.trim()) send({ type: "crewThought", id: helperId, text: paragraph.trim() });
            paragraph = "";
            words += "\n\n";
            break;
          case "tool":
            closeStep();
            step += 1;
            send({ type: "crewStep", id: helperId, callId: `s${step}`, verb: event.name, target: event.detail, diff: [] });
            break;
          case "usage":
            tokens += event.tokens;
            send({ type: "crewTokens", id: helperId, tokens });
            send(event);
            break;
          case "session":
            dispatch({ type: "patch", projectId, patch: { teamSessions: { ...latest(projectId)?.teamSessions, [bot.id]: event.id } } });
            break;
          case "error":
            failed = failed ? `${failed}\n${event.message}` : event.message;
            break;
          case "cancelled":
            stopped = true;
            break;
          default:
            // The bot's own sub-agents and its "done" stay out of the PM's reply.
            break;
        }
      };
      const run = runForeman(
        bot.provider,
        {
          jobId,
          folder,
          prompt: taskPrompt(bot, pmName, task.task, !sessionId, notes),
          sessionId,
          model: bot.model || undefined,
          effort: bot.effort,
          permissionMode: settingsRef.current.permissionMode,
          images: [],
          machine: remoteOf(p?.machine),
        },
        onEvent,
      ).catch((error: unknown) => {
        failed = errorText(error);
      });
      teamJobs.current.set(jobId, run);
      await run;
      teamJobs.current.delete(jobId);
      if (paragraph.trim()) send({ type: "crewThought", id: helperId, text: paragraph.trim() });
      closeStep();
      const report = words.trim() || failed || "";
      const outcome: Report["outcome"] = stopped ? "stopped" : failed && !words.trim() ? "failed" : "done";
      send({ type: "crewDone", id: helperId, outcome, summary: report || null });
      const job = { title: task.task.split("\n")[0]!.slice(0, 80), where: latest(projectId)?.name ?? "", at: Date.now(), ok: outcome === "done" };
      setBots((all) => all.map((b) => (b.id === bot.id ? { ...b, record: afterReply(b.record, tokens, job) } : b)));
      return { name: bot.name, outcome, text: failed && words.trim() ? `${words.trim()}\n\nError: ${failed}` : report };
    },
    [latest, sfx],
  );

  const runOrder = useCallback(
    async (projectId: string, reply: Reply, folder: string, prompt: string, images: string[], skills?: { name: string; path: string }[]): Promise<string> => {
      const p = latest(projectId);
      if (!p?.foreman) return "";
      const team = p.team ? activeTeam(p.team, botsRef.current) : undefined;
      let text = "";
      let roundText = "";
      let cancelled = false;
      let pmTokens = 0;
      // `at` is set when the event comes from the job's record in the background service.
      const onEvent = (event: WorkEvent, at?: number) => {
        if (event.type === "text") {
          text += event.text;
          roundText += event.text;
        }
        if (event.type === "cancelled") cancelled = true;
        if (event.type === "usage") pmTokens += event.tokens;
        // On a team, the reply only ends once the last round is in.
        if (team && event.type === "done") return;
        if (event.type === "hire" && floorRef.current.selectedId === projectId) sfx("clock");
        dispatch({ type: "event", projectId, replyId: reply.id, event, now: at ?? Date.now(), logged: at !== undefined });
      };
      const runPm = (words: string, pictures: string[], called?: { name: string; path: string }[]) => {
        const now = latest(projectId) ?? p;
        return runForeman(
          now.provider,
          {
            jobId: reply.id,
            folder,
            prompt: words,
            sessionId: now.foreman?.sessionId,
            model: now.model || undefined,
            effort: now.effort,
            permissionMode: settingsRef.current.permissionMode,
            images: pictures,
            machine: remoteOf(now.machine),
            skills: called,
          },
          onEvent,
        ).catch((error: unknown) => {
          // Refused before anything streamed (bad input, program missing): close the reply with the reason.
          onEvent({ type: "error", message: errorText(error) });
          onEvent({ type: "done" });
        });
      };
      const whole = (async () => {
        await runPm(prompt, images, skills);
        if (!team) return;
        for (let round = 1; round <= MAX_ROUNDS && !cancelled && !stoppedTeams.current.has(reply.id); round++) {
          const { assignments, unknown } = parseAssignments(roundText, team.bots);
          if (unknown.length) dispatch({ type: "say", projectId, message: sys(`${team.pm.name} assigned ${unknown.join(", ")}, who ${unknown.length === 1 ? "isn't" : "aren't"} on the team`) });
          if (!assignments.length) break;
          const reports = await Promise.all(assignments.map((a) => runTeamBot(projectId, reply, folder, a, team.pm.name, round)));
          if (stoppedTeams.current.has(reply.id)) break;
          roundText = "";
          onEvent({ type: "paragraph" });
          await runPm(reportsPrompt(reports, round, unknown), []);
        }
        if (stoppedTeams.current.has(reply.id) && !cancelled) dispatch({ type: "event", projectId, replyId: reply.id, event: { type: "cancelled" }, now: Date.now() });
        else if (!cancelled) dispatch({ type: "event", projectId, replyId: reply.id, event: { type: "done" }, now: Date.now() });
        stoppedTeams.current.delete(reply.id);
        const pmJob = { title: `PM: ${reply.title ?? "an order"}`, where: latest(projectId)?.name ?? "", at: Date.now(), ok: !cancelled && !stoppedTeams.current.has(reply.id) };
        setBots((all) => all.map((b) => (b.id === team.pm.id ? { ...b, record: afterReply(b.record, pmTokens, pmJob) } : b)));
      })();
      runs.current.set(reply.id, whole);
      await whole;
      runs.current.delete(reply.id);
      // The reply's last events are dispatched but not rendered yet; read it once they are.
      window.setTimeout(() => {
        notifyEnd(projectId, reply.id);
        shiftFeat(projectId, reply.id);
      }, 0);
      if (reply.handover) return text;
      if (statsRef.current.streak > 0) setStats((s) => ({ ...s, lastReplyAt: Date.now() }));

      // A foreman on a last warning keeps the job only if the shift had no failures.
      const after = latest(projectId);
      const done = after?.messages.find((m): m is Reply => m.kind === "reply" && m.id === reply.id);
      if (after?.warned && done && !done.cut) {
        patch(projectId, { warned: false });
        if (done.error || done.crew.some((h) => h.outcome === "failed")) setTimeout(() => void fireRef.current(projectId, { auto: true }), AUTO_FIRE_MS);
        else dispatch({ type: "say", projectId, message: card("Warning lifted", "That shift had no failures, so the foreman keeps the job.", "#6FD6A8") });
      }
      return text;
    },
    [latest, notifyEnd, patch, runTeamBot, sfx],
  );

  // Orders the background service kept running while the window was closed: follow each one from
  // the event this window saw last. Team rounds and handover notes are run from the window, so
  // those can't carry on and are cut off.
  useEffect(() => {
    const cut = (projectId: string, replyId: string) => dispatch({ type: "event", projectId, replyId, event: { type: "cancelled" }, now: Date.now() });
    for (const p of floorRef.current.projects) {
      p.messages.forEach((m, i) => {
        // Already followed: in development React runs this twice.
        if (m.kind !== "reply" || m.done || runs.current.has(m.id)) return;
        if (p.team || m.handover) return cut(p.id, m.id);
        const whole = followJob(m.id, m.seen ?? 0, (event, at) => dispatch({ type: "event", projectId: p.id, replyId: m.id, event, now: at, logged: true }))
          .then(
            (how) => {
              if (how !== "ended") cut(p.id, m.id);
            },
            (error: unknown) => {
              dispatch({ type: "event", projectId: p.id, replyId: m.id, event: { type: "error", message: `Lost track of this order: ${errorText(error)}` }, now: Date.now() });
              cut(p.id, m.id);
            },
          )
          .then(() => {
            runs.current.delete(m.id);
            const order = p.messages[i - 1];
            if (order?.kind === "order" && order.checkpoint) void listChanged(p.id, m.id, p.folder, order.checkpoint);
            window.setTimeout(() => {
              notifyEnd(p.id, m.id);
              shiftFeat(p.id, m.id);
            }, 0);
          });
        runs.current.set(m.id, whole);
      });
    }
    // Once, for what the window found when it opened.
  }, []);


  /** Puts a fresh project on its branch (or in a scratch folder) before its first order. */
  const clockIn = useCallback(
    async (p: Project): Promise<string | undefined> => {
      if (!p.noProject && !p.root && !p.bot) {
        showToast("Pick a folder first, or choose No project.");
        return undefined;
      }
      let folder = p.root;
      let note: string | undefined;
      try {
        if (p.bot) folder = await botHome(p.bot);
        else if (p.noProject) folder = await scratchDir(remoteOf(p.machine));
        else if (p.isRepo && p.branch.mode !== "stay") {
          if (!p.branch.branch.trim()) {
            showToast("Give the branch a name first.");
            return undefined;
          }
          const ready = await gitPrepare({ folder: p.root, mode: p.branch.mode, branch: p.branch.branch.trim(), pull: p.branch.pull, worktree: p.branch.worktree, machine: remoteOf(p.machine) });
          folder = ready.folder;
          note = ready.note;
        }
      } catch (e) {
        showToast(errorText(e));
        return undefined;
      }
      const where = p.noProject ? "no project, just chat" : note ?? (p.isRepo ? `on ${p.currentBranch ?? "the current branch"}` : "not a git repository");
      patch(p.id, { fresh: false, folder, draft: undefined, ...(p.renamed || p.bot ? {} : { name: p.noProject ? "scratch chat" : folderName(p.root) }) });
      const effort = EFFORTS.find((e) => e.id === p.effort)?.name.toLowerCase();
      const on = p.machine ? ` on ${p.machine.name}` : "";
      dispatch({ type: "say", projectId: p.id, message: sys(p.bot ? `Chat with ${p.name} · ${clock()}` : `${p.noProject ? "Scratch chat" : p.root}${on} · ${where} · ${clock()}`) });
      dispatch({
        type: "say",
        projectId: p.id,
        message: sys(`${bossName(p, true)}${p.team ? " (PM)" : ""} clocked in on ${PROVIDERS[p.provider].label} ${modelName(p)}${effort ? `, ${effort} reasoning` : ""}`),
      });
      bannerWord("TIME TO CLOCK IN", p.team ? `${p.foreman?.badge} and the team are on the floor` : `${bossName(p, true)} is on the floor`);
      return folder;
    },
    [bannerWord, patch, showToast],
  );

  const sendNow = useCallback(
    async (out: Outgoing, projectId: string): Promise<boolean> => {
      const start = floorRef.current.projects.find((x) => x.id === projectId);
      if (!start?.foreman || isBusy(start) || busyFiring[start.id]) return false;
      const words = out.words.trim();
      if (!words) return false;
      const bot = start.bot ? botsRef.current.find((b) => b.id === start.bot) : undefined;
      if (start.bot && (!bot || bot.status === "fired")) {
        showToast(bot ? `${bot.name} is fired. Rehire them in the Break Room to talk again.` : "That bot was fired for good.");
        return false;
      }
      const team = start.team ? activeTeam(start.team, botsRef.current) : undefined;
      if (start.team && !team) {
        showToast("This project's PM was fired. Right-click the project and choose Change crew.");
        return false;
      }
      const folder = start.fresh ? await clockIn(start) : start.folder;
      if (!folder) return false;
      const p = latest(start.id) ?? start;
      const foreman = p.foreman ?? start.foreman;

      const reading = readMessage(words, out.keys);
      const points = messagePoints(reading);
      const heatBefore = heatRef.current[p.id] ?? 0;
      const lv = Math.max(levelForHeat(Math.min(MAX_HEAT, heatBefore + sendHeat(points))), messageLevel(points)) as RageLevel;
      const heatNow = heatAfterOrder(heatBefore, points, lv);
      const s = statsRef.current;
      const t = Date.now();
      const streak = nextStreak(s.streak, lv, s.lastReplyAt, t);
      const mult = multiplier(streak);
      const mods = out.mods.max ? { ...out.mods, swarm: MAX_SWARM } : out.mods;
      const bonuses = orderBonuses(lv, reading, mods);
      const total = bonuses.reduce((sum, b) => sum + b.points, 0) * mult;
      const added = addedLines(lv, mods);
      // The agent's own skill: its name leads the prompt for Claude Code, and travels beside it
      // for Codex; either way the words after the name are what the skill works on.
      const skill = out.skill;
      const sent = buildPrompt(skill ? (out.args ?? "") : words, added);
      let prompt = sent;
      const handing = Boolean(foreman.handoverPending && foreman.handover);
      if (handing && foreman.handover) prompt = foreman.recap ? withRecap(foreman.handover, sent) : withHandover(foreman.handover, sent);
      // Once per session, the agent learns how to ask a question the boss answers with a picker.
      if (!foreman.asks) prompt = withPreamble(ASK_RULES, prompt);
      if (handing || !foreman.asks) dispatch({ type: "foreman", projectId: p.id, foreman: { ...foreman, handoverPending: handing ? false : foreman.handoverPending, asks: true } });
      // A new session doesn't know who it's playing: the bot's personality and notes go first.
      if (bot && !foreman.sessionId) prompt = withPreamble(botPreamble(bot, notesFile(folder)), prompt);
      if (team && !foreman.sessionId) {
        const notes = p.machine ? undefined : await botHome(team.pm.id).then(notesFile, () => undefined);
        prompt = withPreamble(pmPreamble(team.pm, team.bots, notes), prompt);
      }
      if (skill && p.provider === "claude") prompt = prompt.trim() ? `/${skill.name}\n\n${prompt}` : `/${skill.name}`;
      const codexSkills = skill && p.provider === "codex" && skill.path ? [{ name: skill.name, path: skill.path }] : undefined;
      // A snapshot of the folder before the order, so /scrap can put it back.
      const checkpoint = p.isRepo && !p.noProject ? await gitCheckpoint(folder, remoteOf(p.machine)).catch(() => null) : null;

      const order: Order = {
        kind: "order",
        id: newId("o"),
        words,
        sent,
        added,
        level: lv,
        points: total,
        mult,
        mods,
        model: modelLabel(p),
        images: out.images,
        checkpoint: checkpoint ?? undefined,
      };
      const reply: Reply = {
        kind: "reply",
        id: newId("r"),
        who: foreman.badge,
        text: "",
        tools: [],
        crew: [],
        done: false,
        asked: mods.swarm >= 2 ? mods.swarm : undefined,
        shift: shiftCount(p) + 1,
        title: words.slice(0, 40),
        startedAt: Date.now(),
        provider: p.provider,
      };
      dispatch({ type: "order", projectId: p.id, order, reply });
      setStats((x) => ({ ...x, streak, bestStreak: Math.max(x.bestStreak, streak), lastReplyAt: 0 }));
      feat({
        type: "order",
        level: lv,
        text: words,
        capsy: reading.capsy,
        bangs: reading.bangs,
        words: reading.words,
        swarm: mods.swarm,
        mega: mods.mega,
        streak,
        streakBefore: s.streak,
        bot: Boolean(p.bot),
        team: Boolean(p.team),
        remote: Boolean(p.machine),
        voice: out.voice,
      });
      quakeBox(lv);
      if (lv < STREAK_FROM && s.streak >= 2) showToast("Streak broken. That was way too polite.");
      if (mult >= 2) shoutWord(`×${mult} STREAK!`, LEVELS[lv].color, false, mult >= 5 ? 92 : mult >= 3 ? 78 : 64);
      award(bonuses, mult, true);
      if (heatNow >= MAX_HEAT) boil(p.id);
      else setHeat(p.id, heatNow);
      const tokensBefore = p.tokens;
      void runOrder(p.id, reply, folder, prompt, out.images, codexSkills).then(() => {
        if (checkpoint) void listChanged(p.id, reply.id, folder, checkpoint);
        if (bot) {
          const spent = (latest(p.id)?.tokens ?? tokensBefore) - tokensBefore;
          const done = latest(p.id)?.messages.find((m): m is Reply => m.kind === "reply" && m.id === reply.id);
          const job = { title: `Chat: ${reply.title ?? "a message"}`, where: "Chat", at: Date.now(), ok: Boolean(done && !done.error && !done.cut) };
          setBots((all) => all.map((b) => (b.id === bot.id ? { ...b, record: afterReply(b.record, spent, job) } : b)));
        }
      });
      return true;
    },
    [award, boil, busyFiring, clockIn, latest, listChanged, quakeBox, runOrder, setHeat, shoutWord, showToast],
  );

  // ——— Orders sent while the foreman is busy wait their turn ———
  const [queue, setQueue] = useState<Record<string, Outgoing[]>>({});
  const draining = useRef(new Set<string>());

  /**
   * Sends an order to the open project, or queues it behind the one the foreman is on. Sent "now",
   * it jumps the queue and the foreman is stopped so it goes at once.
   */
  const send = useCallback(
    async (out: Outgoing, now = false): Promise<boolean> => {
      const id = floorRef.current.selectedId;
      const p = floorRef.current.projects.find((x) => x.id === id);
      if (!id || !p?.foreman || !out.words.trim()) return false;
      const busy = isBusy(p) || busyFiring[id];
      if (now && busy) {
        setQueue((q) => ({ ...q, [id]: [out, ...(q[id] ?? [])] }));
        void shutUpRef.current(id, true);
        return true;
      }
      if (busy || (queue[id]?.length ?? 0) > 0) {
        setQueue((q) => ({ ...q, [id]: [...(q[id] ?? []), out] }));
        return true;
      }
      return sendNow(out, id);
    },
    [busyFiring, queue, sendNow],
  );

  // The next queued order goes as soon as its project's foreman is free.
  useEffect(() => {
    for (const [id, waiting] of Object.entries(queue)) {
      const p = floor.projects.find((x) => x.id === id);
      if (!p || draining.current.has(id)) continue;
      const next = waiting[0];
      if (!next || !p.foreman) {
        setQueue(({ [id]: _gone, ...rest }) => rest);
        continue;
      }
      if (isBusy(p) || busyFiring[id]) continue;
      draining.current.add(id);
      setQueue((q) => ({ ...q, [id]: (q[id] ?? []).slice(1) }));
      void sendNow(next, id).finally(() => draining.current.delete(id));
    }
  }, [floor.projects, queue, busyFiring, sendNow]);

  // ——— Files in and out ———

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
        showToast(`Copied ${sent.length} file${sent.length === 1 ? "" : "s"} into ${where}.`);
        return `I put ${sent.length === 1 ? "this file" : "these files"} in the project folder: ${sent.map((f) => f.name).join(", ")}.`;
      } catch (e) {
        showToast(errorText(e));
        return undefined;
      }
    },
    [latest, showToast],
  );

  const download = useCallback(
    async (projectId: string, top: string, path: string) => {
      const p = latest(projectId);
      if (!p) return;
      try {
        const to = await saveDialog({ title: `Save ${folderName(path)} on this computer`, defaultPath: folderName(path) });
        if (!to) return;
        await downloadFile(top, path, to, remoteOf(p.machine));
        showToast(`Saved ${folderName(path)} to ${to}`);
      } catch (e) {
        showToast(`Couldn't download ${folderName(path)}: ${errorText(e)}`);
      }
    },
    [latest, showToast],
  );

  // ——— Management ———

  const shutUp = useCallback(
    async (projectId: string, keepQueue = false) => {
      const p = latest(projectId);
      const running = p && runningReply(p);
      if (!p || !running) {
        if (p) showToast("Nobody's working right now.");
        return;
      }
      if (stopping[projectId]) return;
      // Shut up means stop: whatever was queued behind this order is dropped too, unless an order
      // is being sent now and the queue is what it jumped.
      if (!keepQueue) setQueue(({ [projectId]: _dropped, ...rest }) => rest);
      const working = running.crew.filter((h) => h.status === "working").length;
      setStopping((s) => ({ ...s, [projectId]: true }));
      addHeat(projectId, SHUT_UP_HEAT);
      shoutWord("SHUT UP.", "#FFF8EE");
      sfx("shut");
      quakeBox(3);
      award([{ label: "Shut up bonus", points: POINTS.shutUp }, ...(working ? [{ label: `Crew silenced ×${working}`, points: POINTS.silenced * working }] : [])]);
      feat({ type: "shutUp", msAfterOrder: Date.now() - (running.startedAt ?? 0) });
      dispatch({
        type: "say",
        projectId,
        message: { kind: "stopped", id: newId("x"), text: p.team ? `${running.who} and ${working} bot${working === 1 ? "" : "s"} stopped at once. Team sent home.` : `Foreman ${running.who} and ${working} helper${working === 1 ? "" : "s"} stopped at once. Crew sent home.` },
      });
      if (statsRef.current.streak > 0) setStats((s) => ({ ...s, lastReplyAt: Date.now() }));
      try {
        await stopReply(running.id);
      } catch (e) {
        showToast(`Couldn't stop the foreman: ${errorText(e)}`);
      } finally {
        setStopping((s) => ({ ...s, [projectId]: false }));
      }
    },
    [addHeat, award, latest, quakeBox, sfx, shoutWord, showToast, stopReply, stopping],
  );
  const shutUpRef = useRef(shutUp);
  shutUpRef.current = shutUp;

  const slip = useCallback(
    (projectId: string, helperIds: string[], quiet = false) => {
      if (!helperIds.length) return;
      dispatch({ type: "slip", projectId, helperIds });
      setStats((s) => ({ ...s, slips: s.slips + helperIds.length }));
      feat({ type: "slip", helpers: helperIds.length });
      if (!quiet) award([{ label: helperIds.length > 1 ? `Pink slips ×${helperIds.length}` : "Pink slip", points: POINTS.slip * helperIds.length }]);
      setSession((s) => (s && helperIds.includes(s.helperId) ? undefined : s));
    },
    [award],
  );

  const slipFinished = useCallback(
    (projectId: string) => {
      const p = latest(projectId);
      const shift = p && currentShift(p);
      if (shift) slip(projectId, shift.crew.filter(canSlip).map((h) => h.id));
    },
    [latest, slip],
  );

  const fire = useCallback(
    async (projectId: string, opts: FireOptions = {}) => {
      const p = latest(projectId);
      if (!p?.foreman || busyFiring[projectId]) return;
      // Firing a bot fires the bot itself: it goes to the Fired pile instead of being replaced.
      if (p.bot) {
        setModal(undefined);
        setBotStatus(p.bot, "fired");
        return;
      }
      // Firing a team's PM breaks up the team; the project goes back to the standard crew.
      if (p.team) {
        setModal(undefined);
        const running = runningReply(p);
        if (running) await stopReply(running.id).catch(() => undefined);
        setBotStatus(p.team.pm, "fired");
        setCrew(projectId, undefined);
        return;
      }
      setBusyFiring((b) => ({ ...b, [projectId]: true }));
      setModal(undefined);
      const old = p.foreman;
      const next = foremanName([old.badge, ...p.fired]);
      const why = opts.auto ? "Last warning ignored. Firing" : opts.clean ? "Clean house: firing" : "Firing";
      dispatch({ type: "say", projectId, message: sys(`${why} ${bossName(p)} · ${clock()}`) });
      if (opts.auto) shoutWord("YOU WERE WARNED", "#FF9F1C");

      const running = runningReply(p);
      if (running) {
        await stopReply(running.id).catch(() => undefined);
      }
      // A foreman who did any work writes the next one a note before leaving.
      let note = "";
      const worked = p.messages.some((m) => m.kind === "reply" && m.who === old.badge && !m.handover && m.done);
      if (worked && old.sessionId) {
        const ask: Reply = { kind: "reply", id: newId("r"), who: old.badge, text: "", tools: [], crew: [], done: false, shift: 0, title: "Handover", handover: true };
        dispatch({ type: "say", projectId, message: ask });
        const folder = latest(projectId)?.folder ?? p.folder;
        note = (await runOrder(projectId, ask, folder, HANDOVER_PROMPT, [])).trim();
        if (note) dispatch({ type: "say", projectId, message: { kind: "handover", id: newId("h"), mode: "sent", from: old.badge, to: next, text: note } });
      }
      await sleep(WALKOUT_MS);
      flashOnce();
      quakeAll();
      shoutWord("FIRED", "#FF1F3D");
      award([{ label: "Fired the foreman", points: POINTS.fire }]);
      addHeat(projectId, FIRE_HEAT);
      setStats((s) => ({ ...s, foremenFired: s.foremenFired + 1 }));
      feat({ type: "fire", orders: p.messages.filter((m) => m.kind === "reply" && m.who === old.badge && !m.handover && m.done).length });
      dispatch({ type: "say", projectId, message: { kind: "slip", id: newId("f"), who: old.badge, at: clock() } });
      patch(projectId, { fired: [old.badge, ...(latest(projectId)?.fired ?? p.fired)], warned: false });
      dispatch({ type: "foreman", projectId, foreman: undefined });

      await sleep(NEW_FOREMAN_MS);
      dispatch({ type: "foreman", projectId, foreman: { badge: next, handover: note || undefined, handoverPending: Boolean(note), shouts: 0 } });
      dispatch({ type: "say", projectId, message: sys(`A new foreman walked onto the floor · ${clock()}`) });
      if (note) dispatch({ type: "say", projectId, message: sys("The new foreman has the handover note. It goes in with your next order.") });
      sfx("ding");
      setBusyFiring((b) => ({ ...b, [projectId]: false }));
    },
    [addHeat, award, busyFiring, flashOnce, latest, patch, quakeAll, runOrder, setBotStatus, setCrew, sfx, shoutWord, stopReply],
  );
  fireRef.current = fire;

  const cleanHouse = useCallback(
    async (projectId: string) => {
      setModal(undefined);
      const p = latest(projectId);
      if (!p?.foreman) return;
      bannerWord("CLEAN HOUSE", "Everybody out. Foreman included.");
      const running = runningReply(p);
      if (running) {
        await stopReply(running.id).catch(() => undefined);
      }
      const shift = currentShift(latest(projectId) ?? p);
      const out = (shift?.crew ?? []).filter((h) => h.status !== "slipped").map((h) => h.id);
      if (out.length) {
        slip(projectId, out, true);
        award([{ label: `Mass pink slip ×${out.length}`, points: POINTS.slip * out.length }]);
      }
      await sleep(CLEAN_HOUSE_PAUSE_MS);
      await fire(projectId, { clean: true });
    },
    [award, bannerWord, fire, latest, slip, stopReply],
  );

  const review = useCallback(
    (projectId: string) => {
      const p = latest(projectId);
      const shift = p && currentShift(p);
      const done = (shift?.crew ?? []).filter((h) => h.outcome === "done" && h.status !== "slipped").sort((a, b) => a.tokens - b.tokens);
      const bad = (shift?.crew ?? []).filter((h) => h.outcome === "failed" && h.status !== "slipped");
      if (!done.length && !bad.length) return showToast("Nothing to review: no finished shift on the floor.");
      const best = done[0];
      if (best) dispatch({ type: "promote", projectId, helperId: best.id });
      const text = `You reviewed the last shift. ${best ? `${helperTag(best.badge)} did the job on the fewest tokens: Employee of the month. ` : ""}${bad.length ? `${bad.length} helper${bad.length === 1 ? "" : "s"} failed and got pink slips.` : "Nobody failed, so nobody got fired."}`;
      dispatch({ type: "say", projectId, message: card("/review", text, "#F2C94C") });
      sfx("ding");
      setTimeout(() => slip(projectId, bad.map((h) => h.id), true), REVIEW_SLIP_MS + bad.length * SLIP_STAGGER_MS);
      award([...(best ? [{ label: "Promotion", points: POINTS.promote }] : []), ...(bad.length ? [{ label: `Pink slips ×${bad.length}`, points: POINTS.slip * bad.length }] : [])]);
    },
    [award, latest, sfx, showToast, slip],
  );

  const scrap = useCallback(
    async (projectId: string) => {
      setModal(undefined);
      const p = latest(projectId);
      const order = p && lastOrder(p);
      if (!p || !order?.checkpoint) return;
      try {
        const done = await gitScrap(p.folder, order.checkpoint, remoteOf(p.machine));
        dispatch({ type: "scrap", projectId, orderId: order.id });
        const text = `You undid every change since your last order: ${done.restored} file${done.restored === 1 ? "" : "s"} put back, ${done.removed} new file${done.removed === 1 ? "" : "s"} removed. How things were just before is kept as git tree ${done.backup.slice(0, 10)}, in case you change your mind.`;
        dispatch({ type: "say", projectId, message: card("/scrap", text, "#FF6B57") });
        shoutWord("SCRAPPED", "#FF6B57");
        quakeBox(2);
        award([{ label: "Scrapped it", points: POINTS.scrap }]);
      } catch (e) {
        showToast(`Couldn't scrap: ${errorText(e)}`);
      }
    },
    [award, latest, quakeBox, shoutWord, showToast],
  );

  const useSkill = useCallback(
    (id: SkillId) => {
      const p = selected && latest(selected.id);
      if (!p || p.fresh) return showToast("Send your first order, then the skills open up.");
      if (id === "shutup") return void shutUp(p.id);
      const cost = SKILLS.find((s) => s.id === id)?.cost ?? 0;
      const shift = currentShift(p);
      switch (id) {
        case "report":
          if (!shift?.crew.some((h) => h.status !== "slipped")) return showToast("Nobody on the floor to report.");
          addHeat(p.id, cost);
          setReportUntil((r) => ({ ...r, [p.id]: Date.now() + REPORT_MS }));
          dispatch({ type: "say", projectId: p.id, message: card("/report", "You asked for a status report. Each helper's answer is in the crew list.", "#F5C542") });
          return sfx("ding");
        case "review":
          addHeat(p.id, cost);
          return review(p.id);
        case "warning":
          if (p.warned) return showToast(`${bossName(p, true)} is already on a last warning.`);
          addHeat(p.id, cost);
          patch(p.id, { warned: true });
          dispatch({ type: "say", projectId: p.id, message: card("/warning", `You warned ${bossName(p)}. If anything fails in the next shift, they get fired automatically.`, "#FF9F1C") });
          shoutWord("LAST WARNING", "#FF9F1C");
          return quakeBox(2);
        case "departments": {
          const on = !p.depts;
          addHeat(p.id, cost);
          patch(p.id, { depts: on });
          return dispatch({ type: "say", projectId: p.id, message: card("/departments", on ? "Helpers are now grouped into teams, guessed from their tasks and shown next to each name." : "Teams removed. Everyone is back in one list.", "#B9A3F5") });
        }
        case "scrap": {
          if (isBusy(p)) return showToast("Stop the crew first (Esc), then scrap.");
          const order = lastOrder(p);
          if (!order) return showToast("Nothing to scrap yet.");
          if (order.scrapped) return showToast("That shift is already scrapped.");
          if (!order.checkpoint) return showToast("Scrap needs a git repository: that order has no checkpoint to go back to.");
          return setModal("scrap");
        }
        case "cleanhouse":
          if (!p.foreman || busyFiring[p.id]) return;
          return setModal("clean");
        default:
          return undefined;
      }
    },
    [addHeat, busyFiring, latest, patch, quakeBox, review, selected, sfx, shoutWord, showToast, shutUp],
  );

  const onMod = useCallback(
    (id: SkillId, on: boolean) => {
      if (!on || !selected) return;
      addHeat(selected.id, SKILLS.find((s) => s.id === id)?.cost ?? 0);
      if (id === "maxswarm") bannerWord("EVERYONE CLOCK IN", `Max swarm: the next order asks for ${MAX_SWARM}`);
    },
    [addHeat, bannerWord, selected],
  );

  const onAngryKey = useCallback(
    (points: number, at: { x: number; y: number }) => {
      const id = floorRef.current.selectedId;
      if (!id) return;
      const at0 = Date.now();
      typing.current = { at: at0, angry: true, rush: Math.min(1, rushNow(typing.current, at0) + RUSH_PER_KEY * (1 + points)) };
      addHeat(id, keyHeat(points));
      if (reduced) return;
      if (settingsRef.current.shake) {
        setJolt((j) => (j === "j1" ? "j2" : "j1"));
        later("jolt", JOLT_MS, () => setJolt(""));
      }
      const root = rootRef.current?.getBoundingClientRect();
      if (points >= 2 && root) fxRef.current?.sparks(at.x - root.left, at.y - root.top, points);
    },
    [addHeat, later, reduced],
  );

  const onTyped = useCallback(() => {
    lastTyped.current = Date.now();
    const now0 = Date.now();
    typing.current = { at: now0, angry: false, rush: rushNow(typing.current, now0) };
  }, []);

  const openHelper = useCallback((projectId: string, helperId: string) => {
    dispatch({ type: "select", projectId });
    setSession({ projectId, helperId });
  }, []);

  const openSettings = useCallback((tab: SettingsTab) => {
    setSettingsTab(tab);
    setModal("settings");
  }, []);

  // The boss's shortcuts (Settings → Shortcuts), from anywhere. Esc is handled below, since it closes things first.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.key === "Escape") return;
      const keys = settingsRef.current.keys;
      const p = floorRef.current.projects.find((x) => x.id === floorRef.current.selectedId);
      if (matches(e, keys.palette)) {
        e.preventDefault();
        setPalette((o) => !o);
      } else if (matches(e, keys.newProject)) {
        e.preventDefault();
        newProject();
      } else if (matches(e, keys.floor) && p && !p.fresh) {
        e.preventDefault();
        setFloorOpen((o) => !o);
      } else if (matches(e, keys.shutUp) && p && isBusy(p)) {
        e.preventDefault();
        void shutUpRef.current(p.id);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [newProject]);

  /** Esc closes the top thing first: a dialog, then a helper's session. With nothing open, and Esc as the Shut up key, it's Shut up. */
  const onRootKey = (e: ReactKeyboardEvent) => {
    if (e.key !== "Escape" || e.defaultPrevented) return;
    if (modal) return setModal(undefined);
    if (session) return setSession(undefined);
    if (settings.keys.shutUp === "Escape" && selected && isBusy(selected)) void shutUp(selected.id);
  };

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

  useEffect(() => feat({ type: "tokens", total: totals.total }), [feat, totals.total]);

  const shift = selected ? currentShift(selected) : undefined;
  const pending = selected ? pendingAsk(selected) : undefined;
  const asking = selected && pending && askAway[selected.id] !== pending.reply.id ? pending : undefined;
  const openSession = session && latest(session.projectId);
  const sessionHelper = openSession && session ? findHelper(openSession, session.helperId) : undefined;
  const moodShort = !selected?.foreman ? "foreman on the way" : boiling || heat >= 95 ? "has left their body" : selected.warned ? "updating their resume" : LEVELS[level].mood.replace(/^is /, "");
  const mood = selected?.foreman ? `${bossName(selected, true)} ${moodShort.startsWith("has") ? moodShort : `is ${moodShort}`}` : "";
  const reporting = Boolean(selected && (reportUntil[selected.id] ?? 0) > now);


  const botMenuItems = (b: Bot): MenuEntry[] => {
    const chat = floor.projects.find((p) => p.bot === b.id);
    const items: MenuEntry[] = [];
    if (b.status !== "fired") items.push({ label: "Chat", onPick: () => chatWithBot(b.id) });
    items.push({ label: "Edit look and personality", onPick: () => openHall(b) });
    if (b.status === "fired") items.push({ label: "Rehire", onPick: () => setBotStatus(b.id, "hire") });
    else {
      items.push({ label: b.status === "bench" ? "Off the bench" : "Add to bench", onPick: () => setBotStatus(b.id, b.status === "bench" ? "hire" : "bench") });
      items.push("gap", { label: `Fire ${b.name}`, danger: true, onPick: () => setBotStatus(b.id, "fired") });
    }
    if (chat) items.push("gap", { label: "Close chat", danger: true, onPick: () => askClose(chat.id) });
    return items;
  };

  /** Everything the command palette offers, built when it opens. */
  const paletteItems = (): PaletteItem[] => {
    const items: PaletteItem[] = [];
    const set = (patch: Partial<Settings>) => setSettings((s) => ({ ...s, ...patch }));
    if (selected && !selected.fresh) {
      if (isBusy(selected)) items.push({ id: "chat-shutup", group: "This chat", label: "Shut up", hint: "stop the foreman and crew", keys: settings.keys.shutUp, run: () => void shutUp(selected.id) });
      for (const m of menuItems(selected, "main")) if (m !== "gap") items.push({ id: `chat-${m.label}`, group: "This chat", label: m.label, run: m.onPick });
    }
    for (const p of floor.projects) {
      if (p.bot) continue;
      const where = [p.noProject ? "no folder" : folderName(p.root), p.machine?.name].filter(Boolean).join(" · ");
      items.push({ id: `p-${p.id}`, group: "Projects", label: sessionTitle(p), hint: where, run: () => dispatch({ type: "select", projectId: p.id }) });
    }
    for (const b of bots) if (b.status !== "fired") items.push({ id: `b-${b.id}`, group: "Bots", label: b.name, hint: b.line, run: () => chatWithBot(b.id) });
    items.push(
      { id: "a-new", group: "Actions", label: "New project", keys: settings.keys.newProject, run: newProject },
      { id: "a-hall", group: "Actions", label: "Open the Break Room", hint: "bots", run: () => openHall() },
      { id: "a-build", group: "Actions", label: "Build a new bot", run: () => openHall(blankBot(newId("bot"))) },
      { id: "a-trophies", group: "Actions", label: "Achievements", run: openTrophies },
      { id: "a-sound", group: "Actions", label: settings.sound ? "Turn sound off" : "Turn sound on", run: () => set({ sound: !settings.sound }) },
    );
    for (const g of GROUP_BYS) if (g.id !== settings.sideView.group) items.push({ id: `a-g-${g.id}`, group: "Actions", label: `Group projects by ${g.name.toLowerCase()}`, run: () => set({ sideView: { ...settings.sideView, group: g.id } }) });
    for (const o of SORT_BYS) if (o.id !== settings.sideView.sort) items.push({ id: `a-s-${o.id}`, group: "Actions", label: `Sort projects by ${o.name.toLowerCase()}`, run: () => set({ sideView: { ...settings.sideView, sort: o.id } }) });
    for (const t of THEMES) items.push({ id: `l-${t.id}`, group: "Look", label: `Theme: ${t.name}`, hint: t.id === settings.theme ? "current" : t.desc, run: () => set({ theme: t.id }) });
    for (const e of EFFECTS) items.push({ id: `l-fx-${e.id}`, group: "Look", label: `Effects: ${e.name}`, hint: e.id === settings.effects ? "current" : undefined, run: () => set({ effects: e.id }) });
    for (const t of SETTINGS_TABS) items.push({ id: `s-${t.id}`, group: "Settings", label: `Settings: ${t.label}`, hint: t.blurb, run: () => openSettings(t.id) });
    return items;
  };

  const menuItems = (p: Project, where: "side" | "main", copy?: string): MenuEntry[] => {
    const close: MenuEntry = { label: p.fresh ? "Discard draft" : "Close project", danger: true, onPick: () => askClose(p.id) };
    const rename: MenuEntry = { label: "Rename", onPick: () => setRenaming(p.id) };
    if (where === "side") return [rename, close];
    const items: MenuEntry[] = [];
    if (copy) items.push({ label: "Copy", onPick: () => void navigator.clipboard.writeText(copy).catch((e: unknown) => showToast(`Couldn't copy: ${errorText(e)}`)) }, "gap");
    items.push(rename);
    if (!p.fresh) {
      items.push({ label: floorOpen ? "Close the floor" : "Open the floor", onPick: () => setFloorOpen(!floorOpen) });
      if (!p.bot) items.push({ label: p.team ? "Change crew…" : "Put a bot team on it…", onPick: () => setModal("crew") });
      if (p.foreman) items.push({ label: `Fire ${bossName(p)}`, danger: true, onPick: () => setModal("fire") });
    }
    items.push("gap", close);
    return items;
  };
  return (
    <div ref={rootRef} className={`app${quaking && !reduced ? " boil" : ""}${reduced ? " still" : ""}`} style={{ borderTop: `${TOP_BAR[stage]} solid ${accent}` }} onKeyDown={onRootKey}>
      <BotDefs />
      <div className="vignette" aria-hidden style={{ boxShadow: VIGNETTE[stage] }} />
      <TitleBar level={level} palette={{ keys: settings.keys.palette, onOpen: () => setPalette(true) }} />
      <div className="body">
          <Sidebar
            update={updates.offer && { version: updates.offer.version, onOpen: () => openSettings("updates") }}
            score={
              <ScoreCard
                accent={accent}
                score={stats.score}
                shown={shown}
                bump={bump}
                streak={stats.streak}
                streakSince={stats.lastReplyAt}
                now={now}
                scoreRef={scoreRef}
                pops={pops && !reduced && settings.popups && <BonusPops pops={pops} color={accent} />}
                trophies={{ got: Object.keys(progress.unlocked).length, total: ACHIEVEMENTS.length }}
                onOpen={openTrophies}
              />
            }
            view={settings.sideView}
            onView={(sideView) => setSettings((s) => ({ ...s, sideView }))}
            projects={floor.projects}
            selectedId={floor.selectedId}
            heats={heats}
            now={now}
            justIn={justIn}
            onSelect={(projectId) => dispatch({ type: "select", projectId })}
            onNew={newProject}
            newKey={settings.keys.newProject}
            onOpenHelper={openHelper}
            renaming={renaming}
            onStartRename={setRenaming}
            onRename={rename}
            onMenu={(projectId, at) => setMenu({ projectId, at, where: "side" })}
            machines={settings.machines}
            access={{
              name: PERMISSIONS.find((o) => o.id === settings.permissionMode)?.name ?? settings.permissionMode,
              danger: settings.permissionMode === "bypassPermissions",
            }}
            onAddMachine={() => openSettings("machines")}
            onSettings={() => openSettings("general")}
            unread={unread}
            bots={{
              roster: bots,
              onChat: chatWithBot,
              onHall: () => openHall(),
              onBuild: () => openHall(blankBot(newId("bot"))),
              onMenu: (botId, at) => setBotMenu({ botId, at }),
            }}
          />
          <main
            className="main"
            style={{ background: MAIN_BG[stage] }}
            onContextMenu={(e) => {
              // Typing fields keep the system menu for cut, copy and paste.
              if (!selected || (e.target instanceof Element && e.target.closest("textarea, input"))) return;
              e.preventDefault();
              setMenu({ projectId: selected.id, at: { x: e.clientX, y: e.clientY }, where: "main", copy: window.getSelection()?.toString() ?? "" });
            }}
          >
            {selected && (
              <PaneHead
                project={selected}
                accent={accent}
                mood={mood}
                moodShort={moodShort}
                tokens={totals.total}
                wasted={totals.wasted}
                onTokens={() => setModal("tokens")}
              />
            )}
            {selected ? (
              <div className="main-row">
                <div className="chat-col">
                  {(!selected.fresh || selected.bot) && (
                    <Chat project={selected} bot={bots.find((b) => b.id === selected.bot)} accent={accent} shakeClass="" stopAbove={composerHeight + CHAT_GAP} onOpenHelper={(id) => openHelper(selected.id, id)} onDownload={(top, path) => void download(selected.id, top, path)} onToast={showToast} onQuote={(text) => toBox(text, "quote")} onEdit={(text) => toBox(text, "edit")} heat={level} face={bots.find((b) => b.id === (selected.bot ?? selected.team?.pm))?.look} />
                  )}
                  <Composer
                    key={selected.id}
                    project={selected}
                    level={level}
                    accent={accent}
                    busy={isBusy(selected) || Boolean(busyFiring[selected.id])}
                    stopping={Boolean(stopping[selected.id])}
                    shift={shift}
                    now={now}
                    reporting={reporting}
                    burnHistory={burnHistory}
                    floorOpen={floorOpen}
                    note={toast}
                    boxClass={[boxShake, jolt].filter(Boolean).join(" ")}
                    boxRef={boxRef}
                    recent={recent}
                    onToggleFloor={() => setFloorOpen(!floorOpen)}
                    onSend={send}
                    onSkill={useSkill}
                    onMod={onMod}
                    onStop={() => void shutUp(selected.id)}
                    onAngryKey={onAngryKey}
                    onTyped={onTyped}
                    onOpenHelper={(id) => openHelper(selected.id, id)}
                    onSlipFinished={() => slipFinished(selected.id)}
                    onPatch={(change) => patch(selected.id, change)}
                    onFolder={(path, machine) => void pickFolder(selected.id, path, machine)}
                    onBrowse={() => void browse(selected.id)}
                    cloning={cloning[selected.id]}
                    cloneInto={cloneInto}
                    onClone={(source, machine, into) => void cloneRepo(selected.id, source, machine, into)}
                    machines={settings.machines}
                    onAddMachine={() => openSettings("machines")}
                    onDropFiles={(paths) => dropFiles(selected.id, paths)}
                    onCloneInto={() => void pickCloneInto()}
                    onNoProject={() => patch(selected.id, { noProject: true, root: "", machine: undefined, ...(selected.renamed ? {} : { name: "scratch chat" }), isRepo: false, branches: [], currentBranch: undefined })}
                    onAgent={(provider: Provider, model: string) => switchAgent(selected.id, provider, model)}
                    onBranch={(plan: BranchPlan) => patch(selected.id, { branch: plan })}
                    crew={
                      !selected.bot
                        ? {
                            label: selected.team ? `Bot team · ${selected.foreman?.badge ?? "PM"}` : "Standard crew",
                            team: Boolean(selected.team),
                            canTeam: bots.filter((b) => b.status !== "fired").length >= 2,
                            onStandard: () => selected.team && setCrew(selected.id, undefined),
                            onTeam: () => setModal("crew"),
                          }
                        : undefined
                    }
                    onToast={showToast}
                    agentSkills={skillsFor(selected)}
                    btw={btws[selected.id]}
                    onBtw={(question) => void askBtw(selected.id, question)}
                    onCloseBtw={() => closeBtw(selected.id)}
                    insert={insert}
                    queued={(queue[selected.id] ?? []).map((o) => o.words)}
                    onQueue={{
                      remove: (i) => setQueue((q) => ({ ...q, [selected.id]: (q[selected.id] ?? []).filter((_, j) => j !== i) })),
                      edit: (i, words) => setQueue((q) => ({ ...q, [selected.id]: (q[selected.id] ?? []).map((o, j) => (j === i ? { ...o, words } : o)) })),
                      sendNow: (i) => {
                        const id = selected.id;
                        setQueue((q) => {
                          const list = q[id] ?? [];
                          const picked = list[i];
                          return picked ? { ...q, [id]: [picked, ...list.filter((_, j) => j !== i)] } : q;
                        });
                        if (isBusy(selected)) void shutUp(id, true);
                      },
                    }}
                    ask={asking && { id: asking.reply.id, ask: asking.ask, who: bossName(selected), onAnswer: (text) => void send({ words: text, keys: [], mods: NO_MODS, images: [] }), onDismiss: () => setAskAway((a) => ({ ...a, [selected.id]: asking.reply.id })) }}
                    sendKey={settings.keys.send}
                    shutUpKey={settings.keys.shutUp}
                    voice={settings.voice.on ? { key: settings.keys.voice, shoutCaps: settings.voice.shoutCaps } : undefined}
                    onShout={onAngryKey}
                  />
                </div>
                {floorOpen && !selected.fresh && (
                  <FloorDrawer
                    project={selected}
                    shift={shift}
                    rage={accent}
                    mood={mood}
                    now={now}
                    reporting={reporting}
                    onClose={() => setFloorOpen(false)}
                    onOpenHelper={(id) => openHelper(selected.id, id)}
                    onSlip={(id) => slip(selected.id, [id])}
                    face={selected.team ? bots.find((b) => b.id === selected.team?.pm)?.look : undefined}
                  />
                )}
              </div>
            ) : (
              <EmptyFloor onNew={newProject} onChat={startChat} />
            )}
          </main>
        </div>
      {!settings.onboarded && <Welcome agent={settings.agent} look={settings} reducedBySystem={systemReduced} onLook={(patch) => setSettings((s) => ({ ...s, ...patch }))} onDone={finishWelcome} />}
      {sessionHelper && openSession && (
        <HelperSession
          helper={sessionHelper.helper}
          folder={openSession.folder}
          rage={accent}
          now={now}
          onClose={() => setSession(undefined)}
          onSlip={() => slip(openSession.id, [sessionHelper.helper.id])}
          onToast={showToast}
        />
      )}
      <canvas ref={canvasRef} className="fx" aria-hidden />
      {flash && <div className="flash" />}
      {shout && !reduced && settings.words && <ShoutWord shout={shout} />}
      {banner && !reduced && settings.words && <BannerWord banner={banner} color={accent} />}
      {(shout || banner) && (reduced || !settings.words) && (
        <div className="sr-only" role="status">
          {shout?.text ?? banner?.text}
        </div>
      )}
      {modal === "fire" && selected?.foreman && (
        <Confirm
          title={`Fire ${bossName(selected)}?`}
          text={
            selected.bot
              ? "They go to the Fired pile in the Break Room and can't chat until you rehire them. Their notes and this chat stay."
              : selected.team
                ? "The PM goes to the Fired pile, the team breaks up, and the project goes back to the standard crew with a recap of this chat."
                : "They write a handover note first. Then they walk out, and a new foreman walks in and gets the note with your next order. Use it when the foreman has lost the plot. To clear out the crew too, use /cleanhouse."
          }
          color="#FF1F3D"
          keep="Keep them"
          go={selected.bot || selected.team ? "Fire them" : "Fire & bring in a new foreman"}
          onClose={() => setModal(undefined)}
          onGo={() => void fire(selected.id)}
        />
      )}
      {modal === "clean" && selected?.foreman && (
        <Confirm
          title="Clean house?"
          text={`${bossName(selected, true)} and the whole crew get pink slips. The foreman writes a handover note first, so the new foreman starts with what matters.`}
          color="#FF1F3D"
          keep="Not today"
          go="Everybody out"
          onClose={() => setModal(undefined)}
          onGo={() => void cleanHouse(selected.id)}
        />
      )}
      {modal === "scrap" && selected && (
        <Confirm
          title="Scrap the last shift?"
          text={`Every file in ${selected.folder} goes back to how it was before your last order: changed files are put back and new files are deleted. That includes edits you made yourself since then. The chat stays, marked Scrapped.`}
          color="#FF6B57"
          keep="Keep the changes"
          go="Scrap it"
          onClose={() => setModal(undefined)}
          onGo={() => void scrap(selected.id)}
        />
      )}
      {menu && latest(menu.projectId) && (
        <ContextMenu
          at={menu.at}
          label={`${projectLabel(latest(menu.projectId)!)} actions`}
          onClose={closeMenu}
          items={menuItems(latest(menu.projectId)!, menu.where, menu.copy)}
        />
      )}
      {modal === "trophies" && <TrophiesDialog progress={progress} onClose={() => setModal(undefined)} />}
      {settings.notify.inApp && (
        <Alerts
          spot={settings.notify.spot}
          top={unlocks[0] && settings.notify.kinds.achievement ? <Unlocked key={`${unlocks[0].id}`} a={unlocks[0]} onOpen={openTrophies} /> : undefined}
          alerts={alerts}
          onDismiss={dismissAlert}
          onOpen={(a) => {
            dismissAlert(a.id);
            if (latest(a.projectId)) dispatch({ type: "select", projectId: a.projectId });
          }}
        />
      )}
      {botMenu && bots.some((b) => b.id === botMenu.botId) && (
        <ContextMenu at={botMenu.at} label="Bot actions" onClose={() => setBotMenu(undefined)} items={botMenuItems(bots.find((b) => b.id === botMenu.botId)!)} />
      )}
      {closing && latest(closing) && (
        <Confirm
          title={`Close ${projectLabel(latest(closing)!)}?`}
          text={
            isBusy(latest(closing)!)
              ? "The foreman and crew are still working. They stop now, and the chat history goes with the project. Files they changed stay changed."
              : "The chat history goes with it. Files in the folder stay as they are."
          }
          color="#FF6B57"
          keep="Keep it"
          go="Close it"
          onClose={() => setClosing(undefined)}
          onGo={() => void closeProject(closing)}
        />
      )}
      {palette && <CommandPalette items={paletteItems()} onClose={() => setPalette(false)} />}
      {modal === "settings" && (
        <SettingsDialog
          settings={settings}
          tab={settingsTab}
          reducedBySystem={systemReduced}
          onTab={setSettingsTab}
          onChange={setSettings}
          onReset={() => {
            localStorage.clear();
            location.reload();
          }}
          onClose={() => setModal(undefined)}
          updates={updates}
          working={floor.projects.filter(isBusy).length}
          bots={bots}
          onBreakRoom={() => openHall()}
          onBuildBot={() => openHall(blankBot(newId("bot")))}
          trophies={{ got: Object.keys(progress.unlocked).length, total: ACHIEVEMENTS.length }}
          onTrophies={openTrophies}
          onPreview={previewAlert}
        />
      )}
      {modal === "crew" && selected && (
        <CrewDialog bots={bots} current={selected.team} started={!selected.fresh} onApply={(team) => setCrew(selected.id, team)} onClose={() => setModal(undefined)} />
      )}
      {modal === "hall" && (
        <BreakRoom bots={bots} projects={floor.projects} onOpenProject={(id) => { setModal(undefined); dispatch({ type: "select", projectId: id }); }} editing={hallBot} onSave={saveBot} onChat={chatWithBot} onStatus={setBotStatus} onForget={forgetBot} onClose={() => setModal(undefined)} />
      )}
      {modal === "tokens" && (
        <TokensDialog
          projects={floor.projects}
          stats={stats}
          onOpenHelper={(projectId, helperId) => {
            setModal(undefined);
            openHelper(projectId, helperId);
          }}
          onClose={() => setModal(undefined)}
        />
      )}
    </div>
  );
}
