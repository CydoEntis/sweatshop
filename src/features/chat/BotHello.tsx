import type { Provider } from "../../shared/types";
import { helloText, type Bot } from "../bots/bots";
import { Markdown } from "./Markdown";
import { Face } from "./MessageParts";

/** A new chat with a bot opens on its hello, drawn as its first reply. Nothing is sent or saved. */
export function BotHello({ bot, provider }: { bot: Bot; provider: Provider }) {
  return (
    <div className="msgin msg">
      <div className="reply">
        <Face provider={provider} face={bot.look} heat={0} />
        <div className="reply-body">
          <div className="reply-text">
            <Markdown text={helloText(bot)} />
          </div>
        </div>
      </div>
    </div>
  );
}
