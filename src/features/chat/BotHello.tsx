import { BotPortrait } from "../bots/BotPortrait";
import { skillsOf, TAG_COLOR, type Bot } from "../bots/bots";

/** The start of every chat with a bot: who they are, what they're good at, and their hello. */
export function BotHello({ bot }: { bot: Bot }) {
  return (
    <div className="bot-hello msgin">
      <BotPortrait look={bot.look} size={112} />
      <div className="col gap6 bot-hello-text">
        <span className="row gap8">
          <span className="disp it bot-hello-name">{bot.name}</span>
          <span className="small" style={{ color: TAG_COLOR[bot.tag] }}>
            {bot.tag}
          </span>
        </span>
        <span className="dim">{bot.line}</span>
        <span className="bot-hello-good">
          {skillsOf(bot).good.map((g) => (
            <span key={g} className="bot-hello-chip">
              {g}
            </span>
          ))}
        </span>
        <p className="bot-hello-say">{bot.lines.hired}</p>
        <span className="tiny dim2">Ask {bot.name} anything. They remember your chats, and you can put them on a project's crew from the Break Room.</span>
      </div>
    </div>
  );
}
