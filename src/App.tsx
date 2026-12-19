import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { useCallback, useEffect, useReducer, useRef, useState, type CSSProperties } from "react";
import { Composer, type Orders } from "./components/Composer";
import { FireDialog } from "./components/FireDialog";
import { Messages } from "./components/Messages";
import { SettingsDialog } from "./components/SettingsDialog";
import { Avatar, Megaphone } from "./components/Art";
import { Furnace } from "./components/Furnace";
import { POP_STAGGER_MS, ScorePops, type Pop } from "./components/ScorePops";
import { Sidebar } from "./components/Sidebar";
import { errorText, keyStatus, runChat, runClaude, stopJob, type KeySource } from "./lib/api";
import {
  chatHistory,
  floorReducer,
  isWorking,
  jobId,
  newId,
  newWorker,
  restore,
  runningJobs,
  totals,
  type ChatTurn,
  type Target,
} from "./lib/floor";
import { folderName } from "./lib/format";
import { burst } from "./lib/fx";
import { addHeat, COLD, heatNow, isBoiling, promptHeat, VENT_TO, type Heat } from "./lib/heat";
import { EVENT_POINTS, nextCombo, scorePrompt, type Bonus } from "./lib/score";
import { clampLevel, HANDOVER_PROMPT, rageify, seededPick } from "./lib/rage";
import { loadFloor, loadSettings, loadStats, saveFloor, saveSettings, saveStats, type Stats } from "./lib/storage";
import type { BossMessage, RageLevel, Settings, WorkEvent, Worker } from "./lib/types";

/** Streaming updates arrive many times a second; saving waits for a quiet moment. */
const SAVE_DELAY_MS = 600;
const SHAKE_MS = 480;
const LEVEL_KEY = "sweatshop.level.v1";
const AUTO_DIAL_KEY = "sweatshop.autodial.v1";
/** How often the gauge, glow and strip follow the cooling heat. */
const HEAT_REFRESH_MS = 200;
/** Typing in anger warms the floor a little per key; sending is what really heats it. */
const HEAT_PER_ANGRY_KEY = 0.5;
const SHUT_UP_HEAT = 8;
const FIRE_HEAT = 15;
const BOIL_MS = 1600;
const STEAM_PUFFS = 44;
const POP_HOLD_MS = 1500;

export default function App() {
  const [floor, dispatch] = useReducer(floorReducer, undefined, () => restore(loadFloor()));
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [keySource, setKeySource] = useState<KeySource>("none");
  const [level, setLevel] = useState<RageLevel>(() => clampLevel(Number(localStorage.getItem(LEVEL_KEY)) || 0));
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [firing, setFiring] = useState<Worker>();
  const [shake, setShake] = useState(0);
  const [alert, setAlert] = useState<string>();
  const [autoDial, setAutoDial] = useState(() => localStorage.getItem(AUTO_DIAL_KEY) === "1");
  const [stats, setStats] = useState<Stats>(loadStats);
  const [heat, setHeat] = useState(0);
  const [boiling, setBoiling] = useState(false);
  const [pops, setPops] = useState<Pop[]>([]);
  const heatRef = useRef<Heat>(COLD);
  const boilingRef = useRef(false);
  const popTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  // Async flows (a swarm, a firing) outlive one render and need the latest worker state.
  const floorRef = useRef(floor);
  floorRef.current = floor;
  const latest = (id: string) => floorRef.current.workers.find((w) => w.id === id);

  useEffect(() => {
    const timer = setTimeout(() => saveFloor(floor), SAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [floor]);
  useEffect(() => saveSettings(settings), [settings]);
  useEffect(() => localStorage.setItem(LEVEL_KEY, String(level)), [level]);
  useEffect(() => localStorage.setItem(AUTO_DIAL_KEY, autoDial ? "1" : "0"), [autoDial]);
  useEffect(() => saveStats(stats), [stats]);
  useEffect(() => {
    const timer = setInterval(() => {
      const now = heatNow(heatRef.current, Date.now());
      setHeat((shown) => (Math.abs(shown - now) < 0.5 ? shown : now));
    }, HEAT_REFRESH_MS);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    keyStatus().then(setKeySource, (error: unknown) => setAlert(errorText(error)));
  }, []);
  useEffect(() => {
    if (!shake) return;
    const timer = setTimeout(() => setShake(0), SHAKE_MS);
    return () => clearTimeout(timer);
  }, [shake]);

  const selected = floor.workers.find((w) => w.id === floor.selectedId);
  const sum = totals(floor.workers);
  const readHeat = useCallback(() => heatNow(heatRef.current, Date.now()), []);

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

  /** Runs one job to the end and returns the text the worker wrote. */
  const runJob = useCallback(
    async (workerId: string, target: Target, prompt: string, history: ChatTurn[]): Promise<string> => {
      const worker = floorRef.current.workers.find((w) => w.id === workerId);
      if (!worker) return "";
      let text = "";
      const onEvent = (event: WorkEvent) => {
        if (event.type === "text") text += event.text;
        dispatch({ type: "event", target, event });
      };
      const id = jobId(target.replyId, target.cardId);
      try {
        if (worker.provider === "claude") {
          await runClaude(
            {
              jobId: id,
              folder: worker.folder ?? "",
              prompt,
              sessionId: worker.sessionId,
              model: settings.claudeModel || undefined,
              permissionMode: settings.permissionMode,
            },
            onEvent,
          );
        } else {
          await runChat({ jobId: id, model: settings.chatModel, messages: history }, onEvent);
        }
      } catch (error) {
        // The job was refused before it streamed anything (bad input, program missing): close the reply.
        onEvent({ type: "error", message: errorText(error) });
        onEvent({ type: "done" });
      }
      setStats((s) => ({ ...s, lastReplyAt: Date.now() }));
      return text;
    },
    [settings],
  );

  const chatReady = () => {
    if (keySource === "none" || !settings.chatModel) {
      setAlert("ChatGPT needs an OpenAI API key and a model. Add them in Settings.");
      setSettingsOpen(true);
      return false;
    }
    return true;
  };

  const hireClaude = async () => {
    try {
      const folder = await openDialog({ directory: true, title: "Which project folder does this worker clock into?" });
      if (typeof folder !== "string") return;
      dispatch({
        type: "hire",
        worker: newWorker("claude", { folder }),
        notice: `Clocked in at ${folderName(folder)}.`,
      });
    } catch (error) {
      setAlert(errorText(error));
    }
  };

  const hireChat = () => {
    if (!chatReady()) return;
    dispatch({ type: "hire", worker: newWorker("chatgpt"), notice: `Clocked in on ${settings.chatModel}.` });
  };

  const send = (worker: Worker, orders: Orders) => {
    if (worker.fired || isWorking(worker)) return;
    if (worker.provider === "chatgpt" && !chatReady()) return;
    const sent = rageify(
      orders.text,
      level,
      { provider: worker.provider, swarm: orders.swarm, megaCook: orders.megaCook },
      seededPick(orders.seed),
    );
    let prompt = sent;
    if (worker.provider === "claude" && worker.handoverPending && worker.handover) {
      prompt = `Handover note from the worker you replaced:\n\n${worker.handover}\n\n---\n\n${sent}`;
      dispatch({ type: "handoverSent", workerId: worker.id });
    }
    const boss: BossMessage = { kind: "boss", id: newId("b"), original: orders.text, sent, level };
    const history: ChatTurn[] = [...chatHistory(worker), { role: "user", content: sent }];
    const replyId = newId("r");
    const cards = worker.provider === "chatgpt" ? orders.swarm : undefined;
    dispatch({ type: "assign", workerId: worker.id, boss, replyId, cards });
    if (level >= 2) setShake(level);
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
    heatUp(promptHeat(level, orders.anger, orders.swarm));
    if (cards) {
      for (let i = 0; i < cards; i++) {
        void runJob(worker.id, { workerId: worker.id, replyId, cardId: String(i) }, prompt, history);
      }
    } else {
      void runJob(worker.id, { workerId: worker.id, replyId }, prompt, history);
    }
  };

  const stopAll = async (worker: Worker) => {
    const results = await Promise.allSettled(runningJobs(worker).map(stopJob));
    const failed = results.find((r): r is PromiseRejectedResult => r.status === "rejected");
    if (failed) setAlert(`Couldn't stop a job: ${errorText(failed.reason)}`);
  };

  const shutUp = async (worker: Worker) => {
    await stopAll(worker);
    award([EVENT_POINTS.shutUp], EVENT_POINTS.shutUp.points);
    heatUp(SHUT_UP_HEAT);
    dispatch({
      type: "notice",
      workerId: worker.id,
      text: level >= 2 ? "DON'T TALK WHILE I'M TALKING." : "Asked to stop.",
    });
  };

  const fire = async (worker: Worker, replace: boolean) => {
    setFiring(undefined);
    await stopAll(worker);
    let handover = "";
    const current = latest(worker.id) ?? worker;
    if (replace && current.messages.some((m) => m.kind === "boss")) {
      const replyId = newId("r");
      const boss: BossMessage = { kind: "boss", id: newId("b"), original: HANDOVER_PROMPT, sent: HANDOVER_PROMPT, level: 0 };
      dispatch({ type: "assign", workerId: worker.id, boss, replyId });
      const history: ChatTurn[] = [...chatHistory(current), { role: "user", content: HANDOVER_PROMPT }];
      handover = (await runJob(worker.id, { workerId: worker.id, replyId }, HANDOVER_PROMPT, history)).trim();
    }
    dispatch({ type: "fire", workerId: worker.id });
    award([EVENT_POINTS.fire], EVENT_POINTS.fire.points);
    heatUp(FIRE_HEAT);
    dispatch({ type: "notice", workerId: worker.id, text: `PINK SLIP: Worker ${worker.badge} has been let go.` });
    if (replace) {
      dispatch({
        type: "hire",
        worker: newWorker(worker.provider, { folder: worker.folder, handover: handover || undefined }),
        notice: `Hired to replace Worker ${worker.badge}.${handover ? " Handover note received." : ""}`,
      });
    }
  };

  const onKeySource = useCallback((source: KeySource) => setKeySource(source), []);

  return (
    <div className={`app level-${level}${shake ? ` shake-${shake}` : ""}${boiling ? " boiling" : ""}`}>
      <Sidebar
        workers={floor.workers}
        selectedId={floor.selectedId}
        tokens={sum.tokens}
        costUsd={sum.costUsd}
        score={stats.score}
        combo={stats.combo}
        heat={heat}
        onSelect={(workerId) => dispatch({ type: "select", workerId })}
        onHireClaude={hireClaude}
        onHireChat={hireChat}
        onSettings={() => setSettingsOpen(true)}
      />
      <main className="main" style={{ "--heat": heat / 100 } as CSSProperties}>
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
              <Avatar provider={selected.provider} fired={selected.fired} size={36} />
              <div className="head-text">
                <h1>
                  Worker {selected.badge}
                  {selected.fired && <span className="pill red">Fired</span>}
                </h1>
                <p title={selected.folder}>
                  {selected.provider === "claude"
                    ? `Claude Code in ${selected.folder ?? "?"}`
                    : `ChatGPT${settings.chatModel ? ` on ${settings.chatModel}` : ""}`}
                </p>
              </div>
              {!selected.fired && (
                <div className="head-actions">
                  <button
                    type="button"
                    className={`ghost${selected.employeeOfTheMonth ? " gold" : ""}`}
                    onClick={() => dispatch({ type: "toggleEmployeeOfTheMonth", workerId: selected.id })}
                    aria-pressed={selected.employeeOfTheMonth}
                  >
                    ★ Employee of the month
                  </button>
                  <button type="button" className="fire" onClick={() => setFiring(selected)}>
                    Fire
                  </button>
                </div>
              )}
            </header>
            <Messages
              worker={selected}
              onPromote={(replyId, cardId) => {
                dispatch({ type: "promote", workerId: selected.id, replyId, cardId });
                award([EVENT_POINTS.promote], EVENT_POINTS.promote.points);
              }}
            />
            {selected.fired ? (
              <p className="cleared">Worker {selected.badge} has cleared their desk.</p>
            ) : (
              <Composer
                key={selected.id}
                provider={selected.provider}
                level={level}
                onLevel={setLevel}
                autoDial={autoDial}
                onAutoDial={setAutoDial}
                heat={heat}
                onAngryKey={(anger) => heatUp(anger * HEAT_PER_ANGRY_KEY)}
                working={isWorking(selected)}
                onSend={(orders) => send(selected, orders)}
                onShutUp={() => void shutUp(selected)}
              />
            )}
          </>
        ) : (
          <div className="empty">
            <Megaphone />
            <h1>Nobody's on the clock.</h1>
            <p>Hire a worker, then tell them what to do. Turn the dial up if they need motivating.</p>
            <div className="hire-cards">
              <button type="button" className="hire-card claude" onClick={hireClaude}>
                <Avatar provider="claude" size={40} />
                <span>
                  <b>Hire Claude Code</b>
                  <small>Clocks into a project folder and builds things.</small>
                </span>
              </button>
              <button type="button" className="hire-card chatgpt" onClick={hireChat}>
                <Avatar provider="chatgpt" size={40} />
                <span>
                  <b>Hire ChatGPT</b>
                  <small>Answers on the chat desk through the OpenAI API.</small>
                </span>
              </button>
            </div>
          </div>
        )}
      </main>
      <SettingsDialog
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        onChange={setSettings}
        keySource={keySource}
        onKeySource={onKeySource}
      />
      <FireDialog worker={firing} onClose={() => setFiring(undefined)} onFire={(w, replace) => void fire(w, replace)} />
    </div>
  );
}
