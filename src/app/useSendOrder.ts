import { useCallback, useEffect, useRef, type RefObject } from "react";
import type { Feat } from "../features/achievements/achievements";
import { botNotes, notesFile } from "../features/bots/botRun";
import { botPreamble, type Bot, type BotJob } from "../features/bots/bots";
import { activeTeam, pmPreamble } from "../features/bots/team";
import { pendingAsk } from "../features/chat/ask";
import type { Outgoing } from "../features/composer/Composer";
import { liveStatus, planBusySend } from "../features/composer/live";
import type { Queue } from "../features/composer/useQueue";
import type { CrewActions } from "../features/crew/useCrewActions";
import { findReply, isBusy, runningReply } from "../features/projects/floor";
import type { FloorApi } from "../features/projects/useFloor";
import { scoreOrder, type OrderScore } from "../features/rage/orderScore";
import { buildPrompt } from "../features/rage/rage";
import type { Score } from "../features/rage/useScore";
import { errorText, gitCheckpoint, remoteOf, sayToForeman } from "../shared/api";
import type { Project, Reply } from "../shared/types";
import { composePrompt, handsOver, newOrder, newReply, orderFeat } from "./order";
import { logLine } from "../shared/problems";

type Deps = {
  floor: FloorApi;
  botsRef: RefObject<Bot[]>;
  findBot: (id: string | undefined) => Bot | undefined;
  recordJob: (botId: string, tokens: number, job: BotJob) => void;
  heatOf: (projectId: string) => number;
  score: Score;
  orderLanded: (projectId: string, scored: OrderScore, streakBefore: number) => void;
  feat: (e: Feat) => void;
  showToast: (text: string) => void;
  clockIn: (p: Project) => Promise<string | undefined>;
  runOrder: (projectId: string, reply: Reply, folder: string, prompt: string, images: string[], skills?: { name: string; path: string }[], before?: () => Promise<void>) => Promise<string>;
  listChanged: (projectId: string, replyId: string, folder: string, checkpoint: string) => Promise<void>;
  crew: CrewActions;
  queue: Queue;
  /** Questions the boss closed, by project: the reply that asked. */
  askAway: Record<string, string>;
  dismissAsk: (projectId: string, replyId: string) => void;
};

/** Sending orders: straight to a free foreman, or into the queue behind a busy one. */
export function useSendOrder(deps: Deps) {
  const { floor, botsRef, findBot, recordJob, heatOf, score, orderLanded, feat, showToast, clockIn, runOrder, listChanged, crew, queue, askAway, dismissAsk } = deps;
  const { dispatch, latest, selectedNow, setForeman } = floor;
  const { projects } = floor.floor;
  const { statsRef, startStreak } = score;
  const { busyFiring, shutUp } = crew;
  const { queue: waiting, add, jump, promote, drop, takeNext } = queue;
  const draining = useRef(new Set<string>());
  /** Projects whose foreman couldn't be reached mid-order, so the boss was told why once. */
  const toldWhy = useRef(new Set<string>());

  /** Says it to the working foreman at once; false when it could not be, and it should wait in the queue. */
  const sayLive = useCallback(
    async (p: Project, out: Outgoing): Promise<boolean> => {
      const running = runningReply(p);
      if (!running || busyFiring[p.id] || planBusySend(out, liveStatus(p, running)) !== "live") return false;
      const heard = await sayToForeman(running.id, out.words.trim(), out.images).catch((e: unknown) => {
        logLine(`couldn't reach the working foreman: ${errorText(e)}`);
        return false;
      });
      if (!heard && !toldWhy.current.has(p.id)) {
        toldWhy.current.add(p.id);
        showToast("The foreman can't take messages mid-order here (an older background service, or the order just ended), so this waits in the queue.");
      }
      return heard;
    },
    [busyFiring, showToast],
  );

  /** A bot's chat reply goes on its record with the tokens it took. */
  const recordChat = useCallback(
    (bot: Bot, projectId: string, reply: Reply, tokensBefore: number) => {
      const after = latest(projectId);
      const done = findReply(after, reply.id);
      const job = { title: `Chat: ${reply.title ?? "a message"}`, where: "Chat", at: Date.now(), ok: Boolean(done && !done.error && !done.cut) };
      recordJob(bot.id, (after?.tokens ?? tokensBefore) - tokensBefore, job);
    },
    [latest, recordJob],
  );

  const sendNow = useCallback(
    async (out: Outgoing, projectId: string): Promise<boolean> => {
      const start = latest(projectId);
      if (!start?.foreman || isBusy(start) || busyFiring[start.id]) return false;
      const words = out.words.trim();
      if (!words) return false;
      const bot = start.bot ? findBot(start.bot) : undefined;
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

      const before = statsRef.current;
      const scored = scoreOrder({ words, keys: out.keys, mods: out.mods }, { heat: heatOf(p.id), streak: before.streak, lastReplyAt: before.lastReplyAt }, Date.now());
      const sent = buildPrompt(out.skill ? (out.args ?? "") : words, scored.added);
      const handing = handsOver(foreman);
      if (handing || !foreman.asks) setForeman(p.id, { ...foreman, handoverPending: handing ? false : foreman.handoverPending, asks: true });
      // A new session doesn't know who it's playing: the bot's instructions and notes go first.
      const fresh = !foreman.sessionId;
      const preambles: string[] = [];
      if (bot && fresh) preambles.push(botPreamble(bot, notesFile(folder)));
      if (team && fresh) preambles.push(pmPreamble(team.pm, team.bots, p.machine ? undefined : await botNotes(team.pm.id)));
      const prompt = composePrompt({ sent, foreman, preambles, skill: out.skill?.name, provider: p.provider });
      const codexSkills = out.skill && p.provider === "codex" && out.skill.path ? [{ name: out.skill.name, path: out.skill.path }] : undefined;

      const reply = newReply(foreman.badge, scored.mods.swarm, p, words);
      const order = newOrder(words, sent, scored, p, out.images);
      // The order shows at once; everything slow happens after it is on screen.
      dispatch({ type: "order", projectId: p.id, order, reply });
      // A snapshot of the folder before the foreman starts, so /scrap can put it back.
      let checkpoint: string | null = null;
      const snapshot = async () => {
        if (!p.isRepo || p.noProject) return;
        try {
          checkpoint = await gitCheckpoint(folder, remoteOf(p.machine));
          if (checkpoint) dispatch({ type: "checkpoint", projectId: p.id, orderId: order.id, checkpoint });
        } catch (e) {
          // Without a checkpoint the reply just shows no diffs; the order itself still goes.
          logLine(`couldn't take a git checkpoint: ${errorText(e)}`);
        }
      };
      startStreak(scored.streak);
      feat(orderFeat(scored, words, before.streak, p, out.voice));
      orderLanded(p.id, scored, before.streak);
      const tokensBefore = p.tokens;
      void runOrder(p.id, reply, folder, prompt, out.images, codexSkills, snapshot).then(() => {
        if (checkpoint) void listChanged(p.id, reply.id, folder, checkpoint);
        if (bot) recordChat(bot, p.id, reply, tokensBefore);
      });
      return true;
    },
    [botsRef, busyFiring, clockIn, dispatch, feat, findBot, heatOf, latest, listChanged, orderLanded, recordChat, runOrder, setForeman, showToast, startStreak, statsRef],
  );

  /** The question still open on a project. Queued orders wait for it to be answered or closed. */
  const openAsk = useCallback(
    (p: Project) => {
      const asked = pendingAsk(p);
      return asked && askAway[p.id] !== asked.reply.id ? asked : undefined;
    },
    [askAway],
  );

  /**
   * Sends an order to the open project, or queues it behind the one the foreman is on. Sent "now",
   * it jumps the queue and the foreman is stopped so it goes at once.
   */
  const send = useCallback(
    async (out: Outgoing, now = false): Promise<boolean> => {
      const p = selectedNow();
      if (!p?.foreman || !out.words.trim()) return false;
      const busy = isBusy(p) || busyFiring[p.id];
      if (now && busy) {
        jump(p.id, out);
        void shutUp(p.id, true);
        return true;
      }
      if (busy && (await sayLive(p, out))) return true;
      // With a question open, what the boss sends is the answer: it goes ahead of the queue.
      if (busy || ((waiting[p.id]?.length ?? 0) > 0 && !openAsk(p))) {
        add(p.id, out);
        return true;
      }
      return sendNow(out, p.id);
    },
    [add, busyFiring, jump, openAsk, sayLive, selectedNow, sendNow, shutUp, waiting],
  );

  /** A queued order sent past the rest; a busy foreman is stopped so it goes at once. */
  const sendQueuedNow = useCallback(
    (projectId: string, index: number) => {
      promote(projectId, index);
      const p = latest(projectId);
      if (p && isBusy(p)) void shutUp(projectId, true);
      const asked = p && openAsk(p);
      if (asked) dismissAsk(projectId, asked.reply.id);
    },
    [dismissAsk, latest, openAsk, promote, shutUp],
  );

  // The next queued order goes as soon as its project's foreman is free.
  useEffect(() => {
    for (const [id, list] of Object.entries(waiting)) {
      const p = projects.find((x) => x.id === id);
      if (!p || draining.current.has(id)) continue;
      const next = list[0];
      if (!next || !p.foreman) {
        drop(id);
        continue;
      }
      if (isBusy(p) || busyFiring[id] || openAsk(p)) continue;
      draining.current.add(id);
      takeNext(id);
      void sendNow(next, id).finally(() => draining.current.delete(id));
    }
  }, [busyFiring, drop, openAsk, projects, sendNow, takeNext, waiting]);

  return { send, sendQueuedNow };
}
