import { useCallback, useState } from "react";
import type { Feat } from "../achievements/achievements";
import { startPick } from "../bots/botRun";
import type { Bot, BotStatus } from "../bots/bots";
import type { Team } from "../bots/team";
import { SKILLS } from "../composer/skills";
import { bossName, card, isBusy, lastOrder, newId, recapOf, runningReply, sys } from "../projects/floor";
import type { FloorApi } from "../projects/useFloor";
import { FIRE_HEAT } from "../rage/heat";
import { HANDOVER_PROMPT } from "../rage/rage";
import { POINTS } from "../rage/score";
import type { RageFx } from "../rage/useRageFx";
import type { Score } from "../rage/useScore";
import { errorText, gitScrap, remoteOf, stopHelper } from "../../shared/api";
import { clock, plural } from "../../shared/format";
import type { Sound } from "../../shared/sound";
import type { Foreman, Project, Reply } from "../../shared/types";
import { canSlip, canStopHelper, currentShift } from "./crew";
import { recapNote, restartWithRecap } from "./handover";
import { foremanName, helperTag } from "./names";
import { logLine, reportError } from "../../shared/problems";

const SHUT_UP_HEAT = SKILLS.find((s) => s.id === "shutup")?.cost ?? 12;
const REVIEW_SLIP_MS = 1400;
const SLIP_STAGGER_MS = 260;
const FIRE_WAIT_MS = 10_000;
const WALKOUT_MS = 500;
const CLEAN_HOUSE_PAUSE_MS = 700;
const NEW_FOREMAN_MS = 1900;
const FIRED_COLOR = "#FF1F3D";
const WARNED_COLOR = "#FF9F1C";
const SCRAP_COLOR = "#FF6B57";

export type FireOptions = { auto?: boolean; clean?: boolean };

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Orders a foreman finished, not counting a handover note. */
const ordersDoneBy = (p: Project, badge: string) => p.messages.filter((m) => m.kind === "reply" && m.who === badge && !m.handover && !m.asideOf && m.done).length;

type Deps = {
  floor: FloorApi;
  fx: RageFx;
  score: Score;
  sfx: (sound: Sound) => void;
  addHeat: (projectId: string, amount: number) => void;
  feat: (e: Feat) => void;
  showToast: (text: string) => void;
  findBot: (id: string | undefined) => Bot | undefined;
  setBotStatus: (botId: string, status: BotStatus) => void;
  stopReply: (replyId: string) => Promise<void>;
  runOrder: (projectId: string, reply: Reply, folder: string, prompt: string, images: string[]) => Promise<string>;
  dropQueue: (projectId: string) => void;
  closeModal: () => void;
  /** Helpers just cleared: a session open on one of them closes. */
  onSlipped: (helperIds: string[]) => void;
};

/** The boss managing the crew: Shut up, clearing helpers, reviews, firing the foreman, scrapping a shift. */
export function useCrewActions(deps: Deps) {
  const { floor, fx, score, sfx, addHeat, feat, showToast, findBot, setBotStatus, stopReply, runOrder, dropQueue, closeModal, onSlipped } = deps;
  const { dispatch, latest, patch, setForeman, say } = floor;
  const { shoutWord, bannerWord, quakeBox, quakeAll, flashOnce } = fx;
  const { award, count, replied } = score;
  /** Projects whose foreman is on the way out. */
  const [busyFiring, setBusyFiring] = useState<Record<string, boolean>>({});
  /** Projects waiting for Shut up to stop the foreman. */
  const [stopping, setStopping] = useState<Record<string, boolean>>({});

  const stopRunning = useCallback(
    async (p: Project) => {
      const running = runningReply(p);
      // Firing goes ahead either way; a foreman that won't stop is told so in its own reply.
      if (running) await stopReply(running.id).catch((e: unknown) => logLine(`couldn't stop the foreman: ${errorText(e)}`));
    },
    [stopReply],
  );

  /** Puts a bot team on a project, or takes it back to the standard crew; a started project's new crew gets a recap. */
  const setCrew = useCallback(
    (projectId: string, team: Team | undefined) => {
      closeModal();
      const p = latest(projectId);
      if (!p?.foreman) return;
      if (isBusy(p)) return showToast("Wait for this order to finish, then change the crew.");
      const pm = team ? findBot(team.pm) : undefined;
      if (team && !pm) return;
      const badge = pm ? pm.name : p.team ? foremanName([p.foreman.badge, ...p.fired]) : p.foreman.badge;
      // The PM runs on its own model; a Chaotic PM rolls one for the session this starts.
      patch(projectId, { team, teamSessions: team ? p.teamSessions : undefined, ...(pm ? { provider: pm.provider, ...startPick(pm) } : {}) });
      if (p.fresh) return setForeman(projectId, { ...p.foreman, badge });
      const recap = recapOf(p.messages);
      setForeman(projectId, { ...restartWithRecap(p.foreman, recap), badge, shouts: 0 });
      const names = team ? team.bots.map((id) => findBot(id)?.name).filter(Boolean).join(", ") : "";
      const line = pm ? `${pm.name} is PM now, with ${names}.` : "Back to the standard crew.";
      say(projectId, sys(`${line}${recapNote(recap)}`));
    },
    [closeModal, findBot, latest, patch, say, setForeman, showToast],
  );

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
      if (!keepQueue) dropQueue(projectId);
      const working = running.crew.filter((h) => h.status === "working").length;
      setStopping((s) => ({ ...s, [projectId]: true }));
      addHeat(projectId, SHUT_UP_HEAT);
      shoutWord("SHUT UP.", "#FFF8EE");
      sfx("shut");
      quakeBox(3);
      award([{ label: "Shut up bonus", points: POINTS.shutUp }, ...(working ? [{ label: `Crew silenced ×${working}`, points: POINTS.silenced * working }] : [])]);
      feat({ type: "shutUp", msAfterOrder: Date.now() - (running.startedAt ?? 0) });
      const text = p.team ? `${running.who} and ${plural(working, "bot")} stopped at once. Team sent home.` : `Foreman ${running.who} and ${plural(working, "employee")} stopped at once. Crew sent home.`;
      say(projectId, { kind: "stopped", id: newId("x"), text });
      replied();
      try {
        await stopReply(running.id);
      } catch (e) {
        reportError("Couldn't stop the foreman", e);
      } finally {
        setStopping((s) => ({ ...s, [projectId]: false }));
      }
    },
    [addHeat, award, dropQueue, feat, latest, quakeBox, replied, say, sfx, shoutWord, showToast, stopReply, stopping],
  );

  const slip = useCallback(
    (projectId: string, helperIds: string[], quiet = false) => {
      if (!helperIds.length) return;
      dispatch({ type: "slip", projectId, helperIds });
      count("slips", helperIds.length);
      feat({ type: "slip", helpers: helperIds.length });
      if (!quiet) award([{ label: helperIds.length > 1 ? `Cleared ×${helperIds.length}` : "Cleared", points: POINTS.slip * helperIds.length }]);
      onSlipped(helperIds);
    },
    [award, count, dispatch, feat, onSlipped],
  );

  /** Fires one working helper: the agent stops it right now, and it counts as a pink slip for points. */
  const fireHelper = useCallback(
    async (projectId: string, helperId: string) => {
      const reply = latest(projectId)?.messages.findLast((m): m is Reply => m.kind === "reply" && m.crew.some((h) => h.id === helperId));
      const helper = reply?.crew.find((h) => h.id === helperId);
      if (!reply || !helper || !canStopHelper(helper)) return;
      dispatch({ type: "firing", projectId, helperId, on: true });
      const giveUp = (why: string) => {
        dispatch({ type: "firing", projectId, helperId, on: false });
        showToast(why);
      };
      try {
        if (!(await stopHelper(reply.id, helperId))) return giveUp("Couldn't fire that employee: its order isn't running any more.");
      } catch (e) {
        return giveUp(`Couldn't fire that employee: ${errorText(e)}`);
      }
      count("slips", 1);
      feat({ type: "slip", helpers: 1 });
      award([{ label: "Fired an employee", points: POINTS.slip }]);
      // The agent confirms by reporting the helper stopped; if it never does, put the button back.
      setTimeout(() => {
        const still = latest(projectId)?.messages.some((m) => m.kind === "reply" && m.crew.some((h) => h.id === helperId && h.firing));
        if (still) giveUp("That employee didn't stop. Try again, or use Shut up.");
      }, FIRE_WAIT_MS);
    },
    [award, count, dispatch, feat, latest, showToast],
  );

  const slipFinished = useCallback(
    (projectId: string) => {
      const p = latest(projectId);
      const shift = p && currentShift(p);
      if (shift) slip(projectId, shift.crew.filter(canSlip).map((h) => h.id));
    },
    [latest, slip],
  );

  // A foreman who did any work writes the next one a note before leaving.
  const handoverNote = useCallback(
    async (projectId: string, p: Project, old: Foreman, next: string) => {
      if (!ordersDoneBy(p, old.badge) || !old.sessionId) return "";
      const ask: Reply = { kind: "reply", id: newId("r"), who: old.badge, text: "", tools: [], crew: [], done: false, shift: 0, title: "Handover", handover: true };
      say(projectId, ask);
      const folder = latest(projectId)?.folder ?? p.folder;
      const note = (await runOrder(projectId, ask, folder, HANDOVER_PROMPT, [])).trim();
      if (note) say(projectId, { kind: "handover", id: newId("h"), mode: "sent", from: old.badge, to: next, text: note });
      return note;
    },
    [latest, runOrder, say],
  );

  const fire = useCallback(
    async (projectId: string, opts: FireOptions = {}) => {
      const p = latest(projectId);
      if (!p?.foreman || busyFiring[projectId]) return;
      // Firing a bot fires the bot itself: it goes to the Fired pile instead of being replaced.
      if (p.bot) {
        closeModal();
        setBotStatus(p.bot, "fired");
        return;
      }
      // Firing a team's PM breaks up the team; the project goes back to the standard crew.
      if (p.team) {
        closeModal();
        await stopRunning(p);
        setBotStatus(p.team.pm, "fired");
        setCrew(projectId, undefined);
        return;
      }
      setBusyFiring((b) => ({ ...b, [projectId]: true }));
      closeModal();
      const old = p.foreman;
      const next = foremanName([old.badge, ...p.fired]);
      const why = opts.auto ? "Last warning ignored. Firing" : opts.clean ? "Clean house: firing" : "Firing";
      say(projectId, sys(`${why} ${bossName(p)} · ${clock()}`));
      if (opts.auto) shoutWord("YOU WERE WARNED", WARNED_COLOR);
      await stopRunning(p);
      const note = await handoverNote(projectId, p, old, next);

      await sleep(WALKOUT_MS);
      flashOnce();
      quakeAll();
      shoutWord("FIRED", FIRED_COLOR);
      award([{ label: "Fired the foreman", points: POINTS.fire }]);
      addHeat(projectId, FIRE_HEAT);
      count("foremenFired");
      feat({ type: "fire", orders: ordersDoneBy(p, old.badge) });
      say(projectId, { kind: "slip", id: newId("f"), who: old.badge, at: clock() });
      patch(projectId, { fired: [old.badge, ...(latest(projectId)?.fired ?? p.fired)], warned: false });
      setForeman(projectId, undefined);

      await sleep(NEW_FOREMAN_MS);
      setForeman(projectId, { badge: next, handover: note || undefined, handoverPending: Boolean(note), shouts: 0 });
      say(projectId, sys(`A new foreman walked onto the floor · ${clock()}`));
      if (note) say(projectId, sys("The new foreman has the handover note. It goes in with your next order."));
      sfx("ding");
      setBusyFiring((b) => ({ ...b, [projectId]: false }));
    },
    [addHeat, award, busyFiring, closeModal, count, feat, flashOnce, handoverNote, latest, patch, quakeAll, say, setBotStatus, setCrew, setForeman, sfx, shoutWord, stopRunning],
  );

  const cleanHouse = useCallback(
    async (projectId: string) => {
      closeModal();
      const p = latest(projectId);
      if (!p?.foreman) return;
      bannerWord("CLEAN HOUSE", "Everybody out. Foreman included.");
      await stopRunning(p);
      const shift = currentShift(latest(projectId) ?? p);
      const out = (shift?.crew ?? []).filter((h) => h.status !== "slipped").map((h) => h.id);
      if (out.length) {
        slip(projectId, out, true);
        award([{ label: `Mass clear-out ×${out.length}`, points: POINTS.slip * out.length }]);
      }
      await sleep(CLEAN_HOUSE_PAUSE_MS);
      await fire(projectId, { clean: true });
    },
    [award, bannerWord, closeModal, fire, latest, slip, stopRunning],
  );

  /** The cheapest finished helper is promoted; the ones who failed are cleared, one by one. */
  const review = useCallback(
    (projectId: string) => {
      const p = latest(projectId);
      const shift = p && currentShift(p);
      const onFloor = (shift?.crew ?? []).filter((h) => h.status !== "slipped");
      const done = onFloor.filter((h) => h.outcome === "done").sort((a, b) => a.tokens - b.tokens);
      const bad = onFloor.filter((h) => h.outcome === "failed");
      if (!done.length && !bad.length) return showToast("Nothing to review: no finished shift on the floor.");
      const best = done[0];
      if (best) dispatch({ type: "promote", projectId, helperId: best.id });
      const praise = best ? `${helperTag(best.badge)} did the job on the fewest tokens: Employee of the month. ` : "";
      const blame = bad.length ? `${plural(bad.length, "employee")} failed and were cleared.` : "Nobody failed, so nobody got fired.";
      say(projectId, card("/review", `You reviewed the last shift. ${praise}${blame}`, "#F2C94C"));
      sfx("ding");
      setTimeout(() => slip(projectId, bad.map((h) => h.id), true), REVIEW_SLIP_MS + bad.length * SLIP_STAGGER_MS);
      award([...(best ? [{ label: "Promotion", points: POINTS.promote }] : []), ...(bad.length ? [{ label: `Cleared ×${bad.length}`, points: POINTS.slip * bad.length }] : [])]);
    },
    [award, dispatch, latest, say, sfx, showToast, slip],
  );

  /** Puts the folder back as it was before the last order. */
  const scrap = useCallback(
    async (projectId: string) => {
      closeModal();
      const p = latest(projectId);
      const order = p && lastOrder(p);
      if (!p || !order?.checkpoint) return;
      try {
        const done = await gitScrap(p.folder, order.checkpoint, remoteOf(p.machine));
        dispatch({ type: "scrap", projectId, orderId: order.id });
        const text = `You undid every change since your last order: ${plural(done.restored, "file")} put back, ${plural(done.removed, "new file")} removed. How things were just before is kept as git tree ${done.backup.slice(0, 10)}, in case you change your mind.`;
        say(projectId, card("/scrap", text, SCRAP_COLOR));
        shoutWord("SCRAPPED", SCRAP_COLOR);
        quakeBox(2);
        award([{ label: "Scrapped it", points: POINTS.scrap }]);
      } catch (e) {
        reportError("Couldn't scrap the changes", e);
      }
    },
    [award, closeModal, dispatch, latest, quakeBox, say, shoutWord, showToast],
  );

  return { busyFiring, stopping, setCrew, shutUp, slip, fireHelper, slipFinished, fire, cleanHouse, review, scrap };
}

export type CrewActions = ReturnType<typeof useCrewActions>;
