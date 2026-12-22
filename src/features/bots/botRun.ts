import { botHome } from "../../shared/api";
import type { WorkEvent } from "../../shared/types";
import { knownChoices } from "../models/useAgentModels";
import { NOTES_FILE, type Bot } from "./bots";
import { sessionPick } from "./strength";
import type { Report } from "./team";

/** The model and reasoning a bot's new session runs on; a Chaotic bot rolls them now. */
export const startPick = (bot: Bot) => sessionPick(bot, knownChoices(bot.provider));

/** A bot's notes file inside its folder, with the folder's own separator. */
export const notesFile = (home: string) => `${home}${home.includes("\\") ? "\\" : "/"}${NOTES_FILE}`;

/** A bot's notes file on this computer, or nothing when its folder can't be made. */
export const botNotes = (botId: string) => botHome(botId).then(notesFile, () => undefined);

/**
 * Folds one team bot's own stream into helper events on the PM's reply: what it says becomes
 * its log, its tool calls its steps, its last words the report the PM gets back.
 */
export function botStream(helperId: string, send: (event: WorkEvent) => void, onSession: (sessionId: string) => void) {
  let words = "";
  let paragraph = "";
  let tokens = 0;
  let step = 0;
  let failed: string | undefined;
  let stopped = false;

  const flushThought = () => {
    if (paragraph.trim()) send({ type: "crewThought", id: helperId, text: paragraph.trim() });
    paragraph = "";
  };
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
        flushThought();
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
        onSession(event.id);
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

  /** The run itself failed before or while it streamed. */
  const fail = (message: string) => {
    failed = message;
  };

  /** Closes the helper's card and returns its report, with the tokens it spent. */
  const finish = (): { outcome: Report["outcome"]; text: string; tokens: number } => {
    flushThought();
    closeStep();
    const said = words.trim();
    const report = said || failed || "";
    const outcome: Report["outcome"] = stopped ? "stopped" : failed && !said ? "failed" : "done";
    send({ type: "crewDone", id: helperId, outcome, summary: report || null });
    return { outcome, text: failed && said ? `${said}\n\nError: ${failed}` : report, tokens };
  };

  return { onEvent, fail, finish };
}
