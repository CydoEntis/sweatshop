import { BOT_DEFS, composeBot, FULL_VIEW, HEAD_VIEW, safePaint } from "../lib/botArt";
import type { BotLook } from "../lib/bots";

/** At this size and below a portrait is cropped to the head, on a dark tile, so the face reads. */
const CROP_AT = 48;

/**
 * A bot, drawn from the designer's layered parts: the whole sticker at big sizes, a head crop on
 * a dark tile at small ones. Raging bots get their angry parts.
 */
export function BotPortrait({ look, raging = false, size = 96, round = false }: { look: BotLook; raging?: boolean; size?: number; round?: boolean }) {
  const crop = size <= CROP_AT;
  return (
    <svg
      width={size}
      height={size}
      viewBox={crop ? HEAD_VIEW : FULL_VIEW}
      className={`bot-portrait${crop ? " crop" : ""}${round ? " round" : ""}${raging ? " raging" : ""}`}
      style={{ color: safePaint(look.paint) }}
      aria-hidden
      // The markup is the app's own bundled art, stacked by composeBot; the look only picks files.
      dangerouslySetInnerHTML={{ __html: composeBot(look, raging) }}
    />
  );
}

/** The gradients, outline filter and clip paths every portrait uses, once per page. */
export function BotDefs() {
  return <svg width="0" height="0" className="bot-defs" aria-hidden dangerouslySetInnerHTML={{ __html: `<defs>${BOT_DEFS}</defs>` }} />;
}
