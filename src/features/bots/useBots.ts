import { useCallback, useEffect, useRef, useState } from "react";
import type { Feat } from "../achievements/achievements";
import { freshProject } from "../projects/floor";
import type { FloorApi } from "../projects/useFloor";
import type { Sound } from "../../shared/sound";
import { loadBots, saveBots } from "../../shared/storage";
import { startPick } from "./botRun";
import { afterReply, untouchedStarter, type Bot, type BotJob, type BotStatus } from "./bots";

const FIRED_COLOR = "#FF1F3D";

type Deps = {
  floor: FloorApi;
  feat: (e: Feat) => void;
  shoutWord: (text: string, color: string) => void;
  sfx: (sound: Sound) => void;
  showToast: (text: string) => void;
  /** A bot's chat came up: whatever was over the floor goes. */
  onChatOpened: () => void;
};

/** The boss's bots, saved as they change: their chats, hiring and firing, and their records. */
export function useBots({ floor: { floorRef, dispatch, select, patch }, feat, shoutWord, sfx, showToast, onChatOpened }: Deps) {
  const [bots, setBots] = useState<Bot[]>(() => {
    const talkedTo = new Set(floorRef.current.projects.filter((p) => p.messages.length > 0).map((p) => p.bot));
    return loadBots().filter((b) => talkedTo.has(b.id) || !untouchedStarter(b));
  });
  const botsRef = useRef(bots);
  botsRef.current = bots;
  useEffect(() => saveBots(bots), [bots]);

  // A chat opened with a bot that's gone and never used goes with it.
  useEffect(() => {
    const kept = new Set(botsRef.current.map((b) => b.id));
    floorRef.current.projects.filter((p) => p.bot && !kept.has(p.bot) && p.messages.length === 0).forEach((p) => dispatch({ type: "remove", projectId: p.id }));
  }, [dispatch, floorRef]);

  const findBot = useCallback((id: string | undefined) => botsRef.current.find((b) => b.id === id), []);

  const addBot = useCallback((bot: Bot) => setBots((all) => [...all, bot]), []);

  /** A job done, added to the bot's record with the tokens it took. */
  const recordJob = useCallback(
    (botId: string, tokens: number, job: BotJob) => setBots((all) => all.map((b) => (b.id === botId ? { ...b, record: afterReply(b.record, tokens, job) } : b))),
    [],
  );

  /** Opens the chat with a bot, starting one the first time. */
  const chatWithBot = useCallback(
    (botId: string) => {
      const bot = findBot(botId);
      if (!bot) return;
      const open = floorRef.current.projects.find((p) => p.bot === botId);
      if (open) select(open.id);
      else {
        const fresh = freshProject();
        // The chat starts the bot's session, so a Chaotic bot rolls its model here.
        const { model, effort } = startPick(bot);
        dispatch({
          type: "add",
          project: { ...fresh, bot: bot.id, name: bot.name, provider: bot.provider, model, effort, foreman: fresh.foreman ? { ...fresh.foreman, badge: bot.name } : fresh.foreman },
        });
      }
      onChatOpened();
    },
    [dispatch, findBot, floorRef, onChatOpened, select],
  );

  const saveBot = useCallback(
    (bot: Bot) => {
      const before = findBot(bot.id);
      if (!before) feat({ type: "bot", what: "built" });
      setBots((all) => (all.some((b) => b.id === bot.id) ? all.map((b) => (b.id === bot.id ? bot : b)) : [...all, bot]));
      // An open chat shows the bot's new name, and a new strength or model from its next order; the
      // personality reaches the agent in its next session. Another agent would need a new session, so
      // that waits for a new chat.
      const retuned = before && (before.model !== bot.model || before.effort !== bot.effort || before.random !== bot.random);
      floorRef.current.projects
        .filter((p) => p.bot === bot.id)
        .forEach((p) => patch(p.id, { name: bot.name, ...(retuned && p.provider === bot.provider ? startPick(bot) : {}) }));
    },
    [feat, findBot, floorRef, patch],
  );

  const setBotStatus = useCallback(
    (botId: string, status: BotStatus) => {
      const bot = findBot(botId);
      if (!bot || bot.status === status) return;
      const wasFired = bot.status === "fired";
      setBots((all) => all.map((b) => (b.id === botId ? { ...b, status, record: status === "fired" ? { ...b.record, fired: b.record.fired + 1 } : b.record } : b)));
      if (status === "fired") {
        feat({ type: "bot", what: "fired" });
        shoutWord("FIRED", FIRED_COLOR);
        sfx("stamp");
        showToast(`${bot.name}: "${bot.lines.fired}"`);
      } else if (wasFired) {
        feat({ type: "bot", what: "rehired" });
        showToast(`${bot.name}: "${bot.lines.rehired}"`);
      } else if (status === "bench") showToast(`${bot.name}: "${bot.lines.hired}"`);
    },
    [feat, findBot, sfx, shoutWord, showToast],
  );

  const forgetBot = useCallback(
    (botId: string) => {
      const bot = findBot(botId);
      setBots((all) => all.filter((b) => b.id !== botId));
      if (bot) showToast(`${bot.name} is gone for good. Their old chats stay readable.`);
    },
    [findBot, showToast],
  );

  return { bots, botsRef, findBot, addBot, recordJob, chatWithBot, saveBot, setBotStatus, forgetBot };
}
