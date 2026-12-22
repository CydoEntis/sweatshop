import { LINE_MAX, NAME_MAX, shuffleLook, type Bot } from "../bots/bots";
import { BotPortrait } from "../bots/BotPortrait";

/** The boss's first bot: its look, name and what they're like. */
export function BotStep({ bot, onBot }: { bot: Bot; onBot: (bot: Bot) => void }) {
  return (
    <>
      <p className="welcome-lead">Bots are characters who remember you. Chat with them, or put them on a project's crew. Give your first one a name and a personality.</p>
      <div className="welcome-bot">
        <div className="col gap8 welcome-bot-face">
          <BotPortrait look={bot.look} size={150} />
          <button type="button" className="btn-quiet small-btn" onClick={() => onBot({ ...bot, look: shuffleLook() })}>
            Shuffle the look
          </button>
        </div>
        <div className="col gap10 grow">
          <label className="col gap4">
            <span className="small strong">Name</span>
            <input className="field" value={bot.name} maxLength={NAME_MAX} placeholder="Gary from Accounts" onChange={(e) => onBot({ ...bot, name: e.target.value })} />
          </label>
          <label className="col gap4">
            <span className="small strong">What they're like</span>
            <input className="field" value={bot.line} maxLength={LINE_MAX} placeholder="Says 'per my last email' a lot." onChange={(e) => onBot({ ...bot, line: e.target.value })} />
          </label>
          <span className="tiny dim">They go on the bench, where a foreman can hire them. The starter bots are there too.</span>
        </div>
      </div>
    </>
  );
}
