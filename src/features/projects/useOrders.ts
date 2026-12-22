import { useCallback, useEffect, useRef, type RefObject } from "react";
import { botNotes, botStream, startPick } from "../bots/botRun";
import type { Bot, BotJob } from "../bots/bots";
import { activeTeam, MAX_ROUNDS, parseAssignments, reportsPrompt, taskPrompt, type Assignment, type Report } from "../bots/team";
import { EFFORTS, modelName } from "../models/models";
import { botHome, errorText, followJob, gitChanged, gitPrepare, remoteOf, runForeman, scratchDir, stopJob } from "../../shared/api";
import { clock, folderName } from "../../shared/format";
import type { Sound } from "../../shared/sound";
import type { Project, Reply, Settings, WorkEvent } from "../../shared/types";
import { PROVIDERS } from "../../shared/ui/Icons";
import { bossName, card, findReply, SCRATCH_NAME, sys } from "./floor";
import type { FloorApi } from "./useFloor";
import { logLine, reportError } from "../../shared/problems";

/** A foreman on a last warning who failed is fired this long after the shift ends. */
const AUTO_FIRE_MS = 900;
const TASK_TITLE_CHARS = 80;
const firstLine = (text: string) => text.trim().split("\n")[0]?.trim() ?? "";

type Skill = { name: string; path: string };
type Team = NonNullable<ReturnType<typeof activeTeam>>;
type Place = { folder: string; note?: string } | { problem: string };

/** Where a fresh project's first order runs: the bot's folder, a scratch folder, or the project on its branch. */
async function placeFor(p: Project): Promise<Place> {
  if (p.bot) return { folder: await botHome(p.bot) };
  if (p.noProject) return { folder: await scratchDir(remoteOf(p.machine)) };
  if (!p.isRepo || p.branch.mode === "stay") return { folder: p.root };
  const branch = p.branch.branch.trim();
  if (!branch) return { problem: "Give the branch a name first." };
  return gitPrepare({ folder: p.root, mode: p.branch.mode, branch, pull: p.branch.pull, worktree: p.branch.worktree, machine: remoteOf(p.machine) });
}

type Deps = {
  floor: FloorApi;
  settingsRef: RefObject<Settings>;
  botsRef: RefObject<Bot[]>;
  recordJob: (botId: string, tokens: number, job: BotJob) => void;
  sfx: (sound: Sound) => void;
  bannerWord: (text: string, sub: string) => void;
  showToast: (text: string) => void;
  /** The foreman replied: the streak window starts. */
  replied: () => void;
  /** An order's reply is in and on screen. */
  onReplyEnd: (projectId: string, replyId: string) => void;
  /** A foreman on a last warning had a failure in their shift. */
  onWarnedFailure: (projectId: string) => void;
};

/** Running orders: the foreman's (or a PM's and their team's) jobs, and following them after a restart. */
export function useOrders({ floor, settingsRef, botsRef, recordJob, sfx, bannerWord, showToast, replied, onReplyEnd, onWarnedFailure }: Deps) {
  const { dispatch, floorRef, latest, patch, say, emit } = floor;
  const runs = useRef(new Map<string, Promise<unknown>>());
  /** Team bots' own jobs, by job id (`<reply id>:<bot id>`). */
  const teamJobs = useRef(new Map<string, Promise<unknown>>());
  /** Team replies the boss stopped, so no new round starts. */
  const stoppedTeams = useRef(new Set<string>());

  const clockSound = useCallback(
    (projectId: string) => {
      if (floorRef.current.selectedId === projectId) sfx("clock");
    },
    [floorRef, sfx],
  );

  // The reply's last events are dispatched but not rendered yet; read it once they are.
  const settle = useCallback((projectId: string, replyId: string) => window.setTimeout(() => onReplyEnd(projectId, replyId), 0), [onReplyEnd]);

  /** Replies still being got ready, and whether the boss has stopped them meanwhile. */
  const preparing = useRef(new Map<string, { stopped: boolean }>());

  /** Stops whatever runs a reply: the foreman or PM, and on a team every bot still on a task. */
  const stopReply = useCallback(async (replyId: string) => {
    const early = preparing.current.get(replyId);
    if (early) early.stopped = true;
    const bots = [...teamJobs.current.keys()].filter((id) => id.startsWith(`${replyId}:`));
    if (bots.length) stoppedTeams.current.add(replyId);
    await Promise.all([stopJob(replyId), ...bots.map((id) => stopJob(id))]);
    await runs.current.get(replyId);
  }, []);

  /** Lists what a finished order changed, so the boss can see it and copy files home. */
  const listChanged = useCallback(
    async (projectId: string, replyId: string, folder: string, checkpoint: string) => {
      const p = latest(projectId);
      if (!p) return;
      try {
        const changed = await gitChanged(folder, checkpoint, remoteOf(p.machine));
        if (changed.files.length) dispatch({ type: "changed", projectId, replyId, changed: { ...changed, before: checkpoint } });
      } catch (e) {
        // Only a convenience: the chat already shows what the crew did.
        logLine(`couldn't list the changed files: ${errorText(e)}`);
      }
    },
    [dispatch, latest],
  );

  /** One bot from a team on its task, shown as a helper on the PM's reply. */
  const runTeamBot = useCallback(
    async (projectId: string, reply: Reply, folder: string, task: Assignment, pmName: string, round: number): Promise<Report> => {
      const p = latest(projectId);
      const { bot } = task;
      const helperId = `${bot.id}-r${round}`;
      const jobId = `${reply.id}:${bot.id}`;
      const send = (event: WorkEvent) => emit(projectId, reply.id, event);
      send({ type: "hire", id: helperId, task: firstLine(task.task), badge: bot.name, look: bot.look });
      clockSound(projectId);
      const sessionId = p?.teamSessions?.[bot.id];
      // A new session starts on the bot's model, or a fresh roll for a Chaotic bot, kept while the session lasts.
      const pick = sessionId ? ((bot.random && p?.teamPicks?.[bot.id]) || { model: bot.model, effort: bot.effort }) : startPick(bot);
      // Notes live on this computer, so a bot working on another machine goes without them.
      const notes = !sessionId && !p?.machine ? await botNotes(bot.id) : undefined;
      const stream = botStream(helperId, send, (id) => {
        const now = latest(projectId);
        patch(projectId, { teamSessions: { ...now?.teamSessions, [bot.id]: id }, teamPicks: { ...now?.teamPicks, [bot.id]: pick } });
      });
      const run = runForeman(
        bot.provider,
        {
          jobId,
          folder,
          prompt: taskPrompt(bot, pmName, task.task, !sessionId, notes),
          sessionId,
          model: pick.model || undefined,
          effort: pick.effort,
          permissionMode: p?.permissionMode ?? settingsRef.current.permissionMode,
          sandbox: p?.sandbox ?? "off",
          images: [],
          machine: remoteOf(p?.machine),
        },
        stream.onEvent,
      ).catch((error: unknown) => stream.fail(errorText(error)));
      teamJobs.current.set(jobId, run);
      await run;
      teamJobs.current.delete(jobId);
      const { outcome, text, tokens } = stream.finish();
      recordJob(bot.id, tokens, { title: task.task.split("\n")[0]!.slice(0, TASK_TITLE_CHARS), where: latest(projectId)?.name ?? "", at: Date.now(), ok: outcome === "done" });
      return { name: bot.name, outcome, text };
    },
    [clockSound, emit, latest, patch, recordJob, settingsRef],
  );

  // A foreman on a last warning keeps the job only if the shift had no failures.
  const judgeWarning = useCallback(
    (projectId: string, replyId: string) => {
      const after = latest(projectId);
      const done = findReply(after, replyId);
      if (!after?.warned || !done || done.cut) return;
      patch(projectId, { warned: false });
      if (done.error || done.crew.some((h) => h.outcome === "failed")) setTimeout(() => onWarnedFailure(projectId), AUTO_FIRE_MS);
      else say(projectId, card("Warning lifted", "That shift had no failures, so the foreman keeps the job.", "#6FD6A8"));
    },
    [latest, onWarnedFailure, patch, say],
  );

  /** Runs one order to the end and returns what the foreman said. */
  const runOrder = useCallback(
    async (projectId: string, reply: Reply, folder: string, prompt: string, images: string[], skills?: Skill[], before?: () => Promise<void>): Promise<string> => {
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
        if (event.type === "hire") clockSound(projectId);
        emit(projectId, reply.id, event, at);
      };
      const runPm = (words: string, pictures: string[], called?: Skill[]) => {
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
            permissionMode: now.permissionMode ?? settingsRef.current.permissionMode,
            sandbox: now.sandbox ?? "off",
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
      const stopped = () => cancelled || stoppedTeams.current.has(reply.id);
      const runRounds = async (t: Team) => {
        for (let round = 1; round <= MAX_ROUNDS && !stopped(); round++) {
          const { assignments, unknown } = parseAssignments(roundText, t.bots);
          if (unknown.length) say(projectId, sys(`${t.pm.name} assigned ${unknown.join(", ")}, who ${unknown.length === 1 ? "isn't" : "aren't"} on the team`));
          if (!assignments.length) break;
          const reports = await Promise.all(assignments.map((a) => runTeamBot(projectId, reply, folder, a, t.pm.name, round)));
          if (stoppedTeams.current.has(reply.id)) break;
          roundText = "";
          onEvent({ type: "paragraph" });
          await runPm(reportsPrompt(reports, round, unknown), []);
        }
        if (!cancelled) emit(projectId, reply.id, { type: stoppedTeams.current.has(reply.id) ? "cancelled" : "done" });
        stoppedTeams.current.delete(reply.id);
        recordJob(t.pm.id, pmTokens, { title: `PM: ${reply.title ?? "an order"}`, where: latest(projectId)?.name ?? "", at: Date.now(), ok: !cancelled });
      };
      const early = { stopped: false };
      preparing.current.set(reply.id, early);
      const whole = (async () => {
        await before?.();
        preparing.current.delete(reply.id);
        // Stopped before anything ran: there is no job to cancel, so the reply is closed here.
        if (early.stopped) return emit(projectId, reply.id, { type: "cancelled" });
        await runPm(prompt, images, skills);
        if (team) await runRounds(team);
      })();
      runs.current.set(reply.id, whole);
      await whole;
      runs.current.delete(reply.id);
      settle(projectId, reply.id);
      if (reply.handover) return text;
      replied();
      judgeWarning(projectId, reply.id);
      return text;
    },
    [botsRef, clockSound, emit, judgeWarning, latest, recordJob, replied, runTeamBot, say, settingsRef, settle],
  );

  // Orders the background service kept running while the window was closed: follow each one from
  // the event this window saw last. Team rounds and handover notes are run from the window, so
  // those can't carry on and are cut off.
  useEffect(() => {
    const cut = (projectId: string, replyId: string) => emit(projectId, replyId, { type: "cancelled" });
    const lose = (projectId: string, replyId: string) => emit(projectId, replyId, { type: "cancelled", lost: true });
    for (const p of floorRef.current.projects) {
      p.messages.forEach((m, i) => {
        // Already followed: in development React runs this twice.
        if (m.kind !== "reply" || m.done || runs.current.has(m.id)) return;
        if (p.team || m.handover) return cut(p.id, m.id);
        const whole = followJob(m.id, m.seen ?? 0, (event, at) => emit(p.id, m.id, event, at))
          .then(
            (how) => {
              if (how !== "ended") lose(p.id, m.id);
            },
            (error: unknown) => {
              emit(p.id, m.id, { type: "error", message: `Lost track of this order: ${errorText(error)}` });
              lose(p.id, m.id);
            },
          )
          .then(() => {
            runs.current.delete(m.id);
            const order = p.messages[i - 1];
            if (order?.kind === "order" && order.checkpoint) void listChanged(p.id, m.id, p.folder, order.checkpoint);
            settle(p.id, m.id);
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
      let place: Place;
      try {
        place = await placeFor(p);
      } catch (e) {
        reportError("Couldn't get the project ready", e);
        return undefined;
      }
      if ("problem" in place) {
        showToast(place.problem);
        return undefined;
      }
      const { folder, note } = place;
      const where = p.noProject ? "no project, just chat" : note ?? (p.isRepo ? `on ${p.currentBranch ?? "the current branch"}` : "not a git repository");
      patch(p.id, { fresh: false, folder, draft: undefined, ...(p.renamed || p.bot ? {} : { name: p.noProject ? SCRATCH_NAME : folderName(p.root) }) });
      const effort = EFFORTS.find((e) => e.id === p.effort)?.name.toLowerCase();
      const on = p.machine ? ` on ${p.machine.name}` : "";
      say(p.id, sys(p.bot ? `Chat with ${p.name} · ${clock()}` : `${p.noProject ? "Scratch chat" : p.root}${on} · ${where} · ${clock()}`));
      say(p.id, sys(`${bossName(p, true)}${p.team ? " (PM)" : ""} clocked in on ${PROVIDERS[p.provider].label} ${modelName(p)}${effort ? `, ${effort} reasoning` : ""}`));
      bannerWord("TIME TO CLOCK IN", p.team ? `${p.foreman?.badge} and the team are on the floor` : `${bossName(p, true)} is on the floor`);
      return folder;
    },
    [bannerWord, patch, say, showToast],
  );

  return { stopReply, listChanged, runOrder, clockIn };
}
