import { open as openFolder } from "@tauri-apps/plugin-dialog";
import { useCallback, useEffect, useReducer, useRef, useState, type CSSProperties } from "react";
import { Composer, type Orders } from "./components/Composer";
import { CrewPanel } from "./components/CrewPanel";
import { FireDialog } from "./components/FireDialog";
import { Messages } from "./components/Messages";
import { ForemanChoices, OpenDialog, PROVIDER_NAMES } from "./components/OpenDialog";
import { SettingsDialog } from "./components/SettingsDialog";
import { Avatar, Megaphone } from "./components/Art";
import { Furnace } from "./components/Furnace";
import { POP_STAGGER_MS, ScorePops, type Pop } from "./components/ScorePops";
import { Sidebar } from "./components/Sidebar";
import { errorText, runForeman, stopJob } from "./lib/api";
import {
  floorReducer,
  isWorking,
  latestCrew,
  newForeman,
  newId,
  newProject,
  restore,
  runningReply,
  totals,
  type Target,
} from "./lib/floor";
import { folderName } from "./lib/format";
import { burst } from "./lib/fx";
import { addHeat, COLD, HEAT_PER_ANGRY_KEY, heatNow, isBoiling, levelForHeat, promptHeat, VENT_TO, type Heat } from "./lib/heat";
import { EVENT_POINTS, nextCombo, scorePrompt, type Bonus } from "./lib/score";
import { HANDOVER_PROMPT, LEVELS, rageify, SHOUTS, seededPick, withHandover } from "./lib/rage";
import { loadFloor, loadSettings, loadStats, saveFloor, saveSettings, saveStats, type Stats } from "./lib/storage";
import type { BossMessage, ForemanMessage, Project, Provider, RageLevel, Settings, WorkEvent } from "./lib/types";

/** Streaming updates arrive many times a second; saving waits for a quiet moment. */
const SAVE_DELAY_MS = 600;
const SHAKE_MS = 480;
/** How often the gauge, glow and strip follow the cooling heat. */
const HEAT_REFRESH_MS = 200;
/** How long the "you're livid" callout stays up after the rage level climbs. */
const LEVEL_UP_MS = 1400;
const SHUT_UP_HEAT = 8;
const FIRE_HEAT = 15;
const DISMISS_HEAT = 4;
const BOIL_MS = 1600;
const STEAM_PUFFS = 44;
const POP_HOLD_MS = 1500;

export default function App() {
  const [floor, dispatch] = useReducer(floorReducer, undefined, () => restore(loadFloor()));
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [openingProject, setOpeningProject] = useState(false);
  const [firing, setFiring] = useState<Project>();
  /** Which order's crew the panel shows, per project, when the boss picked an older one. */
  const [shownCrew, setShownCrew] = useState<Record<string, string>>({});
  const [shake, setShake] = useState(0);
  const [alert, setAlert] = useState<string>();
  const [stats, setStats] = useState<Stats>(loadStats);
  const [heat, setHeat] = useState(0);
  const [boiling, setBoiling] = useState(false);
  const [pops, setPops] = useState<Pop[]>([]);
  const heatRef = useRef<Heat>(COLD);
  const boilingRef = useRef(false);
  const popTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  // Async flows (an order, a firing) outlive one render and need the latest project state.
  const floorRef = useRef(floor);
  floorRef.current = floor;
  const latest = (id: string) => floorRef.current.projects.find((p) => p.id === id);

  useEffect(() => {
    const timer = setTimeout(() => saveFloor(floor), SAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [floor]);
  useEffect(() => saveSettings(settings), [settings]);
  useEffect(() => saveStats(stats), [stats]);
  useEffect(() => {
    const timer = setInterval(() => {
      const now = heatNow(heatRef.current, Date.now());
      setHeat((shown) => (Math.abs(shown - now) < 0.5 ? shown : now));
    }, HEAT_REFRESH_MS);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!shake) return;
    const timer = setTimeout(() => setShake(0), SHAKE_MS);
    return () => clearTimeout(timer);
  }, [shake]);

  // The rage level isn't chosen: it is wherever the heat has climbed to.
  const level = levelForHeat(heat);
  const [levelUp, setLevelUp] = useState<{ level: RageLevel; id: number }>();
  const shownLevel = useRef(level);
  useEffect(() => {
    if (level > shownLevel.current) setLevelUp({ level, id: Date.now() });
    shownLevel.current = level;
  }, [level]);
  useEffect(() => {
    if (!levelUp) return;
    const timer = setTimeout(() => setLevelUp(undefined), LEVEL_UP_MS);
    return () => clearTimeout(timer);
  }, [levelUp]);

  const selected = floor.projects.find((p) => p.id === floor.selectedId);
  const sum = totals(floor.projects);
  const readHeat = useCallback(() => heatNow(heatRef.current, Date.now()), []);
  const crewReply = selected
    ? (selected.messages.find((m): m is ForemanMessage => m.kind === "foreman" && m.id === shownCrew[selected.id]) ??
      latestCrew(selected))
    : undefined;

  /** Shows the bonuses one after another, then the total, and banks the points. */
  const award = useCallback((bonuses: readonly Bonus[], total: number, multiplier = 1) => {
    const next: Pop[] = bonuses.map((b) => ({ id: newId("p"), label: b.label, points: b.points, kind: "bonus" }));
    if (multiplier > 1) next.push({ id: newId("p"), label: `Combo ×${multiplier}`, kind: "event" });
    if (bonuses.length > 1 || multiplier > 1) next.push({ id: newId("p"), label: "", points: total, kind: "total" });
    setPops(next);
    clearTimeout(popTimer.current);
    popTimer.current = setTimeout(() => setPops([]), POP_HOLD_MS + next.length * POP_STAGGER_MS);
    setStats((s) => ({ ...s, score: s.score + total }));
  }, []);

  const boil = useCallback(() => {
    if (boilingRef.current) return;
    boilingRef.current = true;
    setBoiling(true);
    setShake(3);
    burst("steam", STEAM_PUFFS);
    setStats((s) => ({ ...s, boils: s.boils + 1 }));
    award([EVENT_POINTS.boil], EVENT_POINTS.boil.points);
    setTimeout(() => {
      heatRef.current = { value: VENT_TO, at: Date.now() };
      setHeat(VENT_TO);
      boilingRef.current = false;
      setBoiling(false);
    }, BOIL_MS);
  }, [award]);

  const heatUp = useCallback(
    (amount: number) => {
      const now = Date.now();
      heatRef.current = addHeat(heatRef.current, amount, now);
      setHeat(heatRef.current.value);
      if (isBoiling(heatRef.current, now)) boil();
    },
    [boil],
  );

  /** Runs one order to the end and returns what the foreman said. */
  const runOrder = useCallback(
    async (projectId: string, replyId: string, prompt: string): Promise<string> => {
      const project = floorRef.current.projects.find((p) => p.id === projectId);
      if (!project?.foreman) return "";
      const target: Target = { projectId, replyId };
      let text = "";
      const onEvent = (event: WorkEvent) => {
        if (event.type === "text") text += event.text;
        dispatch({ type: "event", target, event });
      };
      try {
        await runForeman(
          project.provider,
          {
            jobId: replyId,
            folder: project.folder,
            prompt,
            sessionId: project.foreman.sessionId,
            model: (project.provider === "claude" ? settings.claudeModel : settings.codexModel) || undefined,
            permissionMode: settings.permissionMode,
          },
          onEvent,
        );
      } catch (error) {
        // The order was refused before anything streamed (bad input, program missing): close the reply.
        onEvent({ type: "error", message: errorText(error) });
        onEvent({ type: "done" });
      }
      setStats((s) => ({ ...s, lastReplyAt: Date.now() }));
      return text;
    },
    [settings],
  );

  const pickProject = async (provider: Provider) => {
    setOpeningProject(false);
    try {
      const folder = await openFolder({ directory: true, title: `Which project does the ${PROVIDER_NAMES[provider]} foreman run?` });
      if (typeof folder !== "string") return;
      const project = newProject(folder, provider);
      dispatch({ type: "open", project });
      dispatch({
        type: "notice",
        projectId: project.id,
        text: `Foreman ${project.foreman?.badge} clocks in at ${folderName(folder)}.`,
      });
    } catch (error) {
      setAlert(errorText(error));
    }
  };

  const assign = (project: Project, boss: BossMessage) => {
    const replyId = newId("r");
    dispatch({ type: "assign", projectId: project.id, boss, replyId });
    // A new order's crew takes over the panel.
    setShownCrew(({ [project.id]: _, ...rest }) => rest);
    return replyId;
  };

  const send = (project: Project, orders: Orders) => {
    const foreman = project.foreman;
    if (!foreman || isWorking(project)) return;
    // Read the heat now, not from the last render, so the order goes out at the level just reached.
    const level = levelForHeat(heatNow(heatRef.current, Date.now()));
    const sent = rageify(orders.text, level, { swarm: orders.swarm, megaCook: orders.megaCook }, seededPick(orders.seed));
    let prompt = sent;
    if (foreman.handoverPending && foreman.handover) {
      prompt = withHandover(foreman.handover, sent);
      dispatch({ type: "handoverSent", projectId: project.id });
    }
    const replyId = assign(project, { kind: "boss", id: newId("b"), original: orders.text, sent, level });
    if (level >= 1) setShake(level);
    const combo = nextCombo(stats.combo, stats.lastReplyAt, Date.now());
    const points = scorePrompt({
      level,
      text: orders.text,
      capsLock: orders.capsLock,
      peakKps: orders.peakKps,
      swarm: orders.swarm,
      megaCook: orders.megaCook,
      combo,
    });
    setStats((s) => ({ ...s, combo, bestCombo: Math.max(s.bestCombo, combo) }));
    award(points.bonuses, points.total, points.multiplier);
    heatUp(promptHeat(orders.anger, orders.swarm, orders.megaCook));
    void runOrder(project.id, replyId, prompt);
  };

  const stopFloor = async (project: Project) => {
    const running = runningReply(project);
    if (!running) return;
    try {
      await stopJob(running.id);
    } catch (error) {
      setAlert(`Couldn't stop the foreman: ${errorText(error)}`);
    }
  };

  const shutUp = async (project: Project) => {
    await stopFloor(project);
    award([EVENT_POINTS.shutUp], EVENT_POINTS.shutUp.points);
    heatUp(SHUT_UP_HEAT);
    dispatch({
      type: "notice",
      projectId: project.id,
      text: level >= 2 ? "EVERYBODY STOP. NOBODY TALKS WHILE I'M TALKING." : "Asked the floor to stop.",
    });
  };

  const fire = async (project: Project, replace: boolean) => {
    setFiring(undefined);
    await stopFloor(project);
    let handover = "";
    const current = latest(project.id) ?? project;
    const worked = current.messages.some((m) => m.kind === "foreman" && m.foremanBadge === current.foreman?.badge);
    if (replace && worked) {
      const replyId = assign(current, { kind: "boss", id: newId("b"), original: HANDOVER_PROMPT, sent: HANDOVER_PROMPT, level: 0 });
      handover = (await runOrder(project.id, replyId, HANDOVER_PROMPT)).trim();
    }
    dispatch({ type: "fire", projectId: project.id, replacement: replace ? newForeman(handover || undefined) : undefined });
    award([EVENT_POINTS.fire], EVENT_POINTS.fire.points);
    heatUp(FIRE_HEAT);
  };

  const crewTarget = (project: Project): Target | undefined =>
    crewReply ? { projectId: project.id, replyId: crewReply.id } : undefined;

  return (
    <div className={`app level-${level}${shake ? ` shake-${shake}` : ""}${boiling ? " boiling" : ""}`}>
      <Sidebar
        projects={floor.projects}
        selectedId={floor.selectedId}
        tokens={sum.tokens}
        costUsd={sum.costUsd}
        score={stats.score}
        combo={stats.combo}
        heat={heat}
        onSelect={(projectId) => dispatch({ type: "select", projectId })}
        onOpen={() => setOpeningProject(true)}
        onSettings={() => setSettingsOpen(true)}
      />
      <span className="ragebar" aria-hidden />
      <main className="main" style={{ "--heat": heat / 100 } as CSSProperties}>
        {levelUp && (
          <div key={levelUp.id} className={`levelup level-${levelUp.level}`} role="status">
            {LEVELS[levelUp.level]?.arrive}
          </div>
        )}
        <Furnace heat={readHeat} />
        <ScorePops pops={pops} />
        {boiling && (
          <div className="boil-stamp" role="status">
            BOILING POINT
          </div>
        )}
        {alert && (
          <div className="alert" role="alert">
            <span>{alert}</span>
            <button type="button" onClick={() => setAlert(undefined)}>
              Dismiss
            </button>
          </div>
        )}
        {selected ? (
          <>
            <header className="head">
              <Avatar provider={selected.provider} fired={!selected.foreman} size={36} />
              <div className="head-text">
                <h1>{folderName(selected.folder)}</h1>
                <p title={selected.folder}>
                  {selected.foreman ? `Foreman ${selected.foreman.badge}` : "No foreman"} · {PROVIDER_NAMES[selected.provider]} ·{" "}
                  {selected.folder}
                </p>
              </div>
              <div className="head-actions">
                {selected.foreman && (
                  <button type="button" className="fire" onClick={() => setFiring(selected)}>
                    Fire foreman
                  </button>
                )}
                {!isWorking(selected) && (
                  <button type="button" className="ghost" onClick={() => dispatch({ type: "close", projectId: selected.id })}>
                    Close floor
                  </button>
                )}
              </div>
            </header>
            {level >= 2 && (
              <div className={`ticker level-${level}`} aria-hidden>
                <div className="ticker-track">
                  {[0, 1].map((copy) => (
                    <span key={copy}>
                      {SHOUTS.map((line) => (
                        <span key={line}>{line}</span>
                      ))}
                    </span>
                  ))}
                </div>
              </div>
            )}
            <Messages
              project={selected}
              shownCrew={crewReply?.id}
              onShowCrew={(replyId) => setShownCrew((s) => ({ ...s, [selected.id]: replyId }))}
            />
            {selected.foreman ? (
              <Composer
                key={`${selected.id}:${selected.foreman.badge}`}
                level={level}
                heat={heat}
                onAngryKey={(anger) => heatUp(anger * HEAT_PER_ANGRY_KEY)}
                working={isWorking(selected)}
                onSend={(orders) => send(selected, orders)}
                onShutUp={() => void shutUp(selected)}
              />
            ) : (
              <div className="no-foreman">
                <p>Nobody's running this floor.</p>
                <button
                  type="button"
                  className="btn"
                  onClick={() => dispatch({ type: "hireForeman", projectId: selected.id, foreman: newForeman() })}
                >
                  Hire a new foreman
                </button>
              </div>
            )}
          </>
        ) : (
          <div className="empty">
            <Megaphone />
            <h1>The floor is empty.</h1>
            <p>Open a project and pick a foreman. You yell at the foreman; the foreman hires the crew.</p>
            <ForemanChoices onPick={(provider) => void pickProject(provider)} />
          </div>
        )}
      </main>
      {selected && (
        <CrewPanel
          project={selected}
          reply={crewReply}
          onDismiss={(employeeId) => {
            const target = crewTarget(selected);
            if (!target) return;
            dispatch({ type: "dismiss", target, employeeId });
            award([EVENT_POINTS.dismiss], EVENT_POINTS.dismiss.points);
            heatUp(DISMISS_HEAT);
          }}
          onPromote={(employeeId) => {
            const target = crewTarget(selected);
            if (!target) return;
            const wasPromoted = crewReply?.crew.find((e) => e.id === employeeId)?.promoted;
            dispatch({ type: "promote", target, employeeId });
            if (!wasPromoted) award([EVENT_POINTS.promote], EVENT_POINTS.promote.points);
          }}
        />
      )}
      <OpenDialog open={openingProject} onClose={() => setOpeningProject(false)} onPick={(p) => void pickProject(p)} />
      <SettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} settings={settings} onChange={setSettings} />
      <FireDialog project={firing} onClose={() => setFiring(undefined)} onFire={(p, replace) => void fire(p, replace)} />
    </div>
  );
}
