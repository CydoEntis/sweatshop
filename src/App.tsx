import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { Composer, type Orders } from "./components/Composer";
import { FireDialog } from "./components/FireDialog";
import { Messages } from "./components/Messages";
import { Roster } from "./components/Roster";
import { SettingsDialog } from "./components/SettingsDialog";
import { TopBar } from "./components/TopBar";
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
import { folderName, providerLabel } from "./lib/format";
import { clampLevel, HANDOVER_PROMPT, rageify, seededPick } from "./lib/rage";
import { loadFloor, loadSettings, saveFloor, saveSettings } from "./lib/storage";
import type { BossMessage, RageLevel, Settings, WorkEvent, Worker } from "./lib/types";

/** Streaming updates arrive many times a second; saving waits for a quiet moment. */
const SAVE_DELAY_MS = 600;
const SHAKE_MS = 480;
const LEVEL_KEY = "sweatshop.level.v1";

export default function App() {
  const [floor, dispatch] = useReducer(floorReducer, undefined, () => restore(loadFloor()));
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [keySource, setKeySource] = useState<KeySource>("none");
  const [level, setLevel] = useState<RageLevel>(() => clampLevel(Number(localStorage.getItem(LEVEL_KEY)) || 0));
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [firing, setFiring] = useState<Worker>();
  const [shake, setShake] = useState(0);
  const [alert, setAlert] = useState<string>();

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
    dispatch({ type: "notice", workerId: worker.id, text: `PINK SLIP: Worker #${worker.badge} has been let go.` });
    if (replace) {
      dispatch({
        type: "hire",
        worker: newWorker(worker.provider, { folder: worker.folder, handover: handover || undefined }),
        notice: `Hired to replace Worker #${worker.badge}.${handover ? " Handover note received." : ""}`,
      });
    }
  };

  const onKeySource = useCallback((source: KeySource) => setKeySource(source), []);

  return (
    <div className={`app level-${level}${shake ? ` shake-${shake}` : ""}`}>
      <TopBar
        tokens={sum.tokens}
        costUsd={sum.costUsd}
        ragePrompts={sum.ragePrompts}
        onSettings={() => setSettingsOpen(true)}
      />
      {alert && (
        <div className="alert" role="alert">
          <span>{alert}</span>
          <button type="button" className="btn ghost small" onClick={() => setAlert(undefined)}>
            Dismiss
          </button>
        </div>
      )}
      <div className="body">
        <Roster
          workers={floor.workers}
          selectedId={floor.selectedId}
          onSelect={(workerId) => dispatch({ type: "select", workerId })}
          onHireClaude={hireClaude}
          onHireChat={hireChat}
        />
        <main className="floor">
          {selected ? (
            <>
              <div className="floor-head">
                <span className={`chip ${selected.provider}`}>{providerLabel(selected.provider)}</span>
                <h2>Worker #{selected.badge}</h2>
                {selected.folder && (
                  <span className="muted small floor-folder" title={selected.folder}>
                    {selected.folder}
                  </span>
                )}
                <span className="spacer" />
                {!selected.fired && (
                  <>
                    <button
                      type="button"
                      className={`btn ghost small${selected.employeeOfTheMonth ? " gold" : ""}`}
                      onClick={() => dispatch({ type: "toggleEmployeeOfTheMonth", workerId: selected.id })}
                      aria-pressed={selected.employeeOfTheMonth}
                    >
                      ★ Employee of the month
                    </button>
                    <button type="button" className="btn danger small" onClick={() => setFiring(selected)}>
                      Fire
                    </button>
                  </>
                )}
              </div>
              <Messages
                worker={selected}
                onPromote={(replyId, cardId) => dispatch({ type: "promote", workerId: selected.id, replyId, cardId })}
              />
              {selected.fired ? (
                <div className="fired-foot">
                  <span className="stamp">FIRED</span>
                  <span className="muted">This worker has cleared their desk.</span>
                </div>
              ) : (
                <Composer
                  key={selected.id}
                  provider={selected.provider}
                  level={level}
                  onLevel={setLevel}
                  working={isWorking(selected)}
                  onSend={(orders) => send(selected, orders)}
                  onShutUp={() => void shutUp(selected)}
                />
              )}
            </>
          ) : (
            <div className="empty-floor big">
              <p className="stencil">The floor is empty.</p>
              <p className="muted">Hire Claude Code into a project folder, or put ChatGPT on the chat desk.</p>
              <div className="hire-row">
                <button type="button" className="btn hire" onClick={hireClaude}>
                  Hire Claude Code
                </button>
                <button type="button" className="btn hire" onClick={hireChat}>
                  Hire ChatGPT
                </button>
              </div>
            </div>
          )}
        </main>
      </div>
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
