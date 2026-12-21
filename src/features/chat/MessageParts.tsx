import { useEffect, useState } from "react";
import { imagePreview } from "../../shared/api";
import { folderName } from "../../shared/format";
import type { Provider } from "../../shared/types";
import { BotPortrait } from "../bots/BotPortrait";
import type { BotLook } from "../bots/bots";
import { Dots } from "../../shared/ui/Dots";
import { LiveClock } from "./LiveLine";
import { ZoomImage } from "../../shared/ui/ZoomImage";
import { ForemanAvatar, Stroke } from "../../shared/ui/Icons";
import { reportError } from "../../shared/problems";

export const QUOTE_ICON = "M7 7H4v5h3l-2 5M17 7h-3v5h3l-2 5";
export const PENCIL_ICON = "M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4";

const previews = new Map<string, Promise<string>>();

/** A picture sent with an order, or its name while it loads or if it can't. */
export function Thumb({ path }: { path: string }) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    let live = true;
    if (!previews.has(path)) previews.set(path, imagePreview(path));
    previews.get(path)?.then(
      (u) => live && setUrl(u),
      () => previews.delete(path),
    );
    return () => {
      live = false;
    };
  }, [path]);
  return url ? <ZoomImage src={url} alt={folderName(path)} /> : <span className="thumb-missing mono tiny">{folderName(path)}</span>;
}

export type MessageAction = { label: string; icon: string; title: string; run: () => void };

/** Copy and Quote, or Copy and Edit, as icons shown while the pointer is over a message. */
export function MessageActions({ items }: { items: MessageAction[] }) {
  return (
    <span className="msg-acts">
      {items.map((a) => (
        <button key={a.label} type="button" aria-label={a.label} title={a.title} onClick={a.run}>
          <Stroke d={a.icon} size={14} width={2} />
        </button>
      ))}
    </span>
  );
}

export const copyText = (text: string, onToast: (t: string) => void, what: string) =>
  void navigator.clipboard.writeText(text).then(
    () => onToast(`${what} copied`),
    (e: unknown) => reportError(`Couldn't copy the ${what.toLowerCase()}`, e),
  );

/** Who's talking, and how it looks: a bot chat's portrait, or the factory face reddening with the floor's heat (0 to 3). */
export type Speaker = { provider: Provider; face?: BotLook; heat: number };

const FACE_SIZE = 40;

export function Face({ face, heat }: Speaker) {
  return face ? (
    <span className="avatar foreman" style={{ width: FACE_SIZE, height: FACE_SIZE }} aria-hidden>
      <BotPortrait look={face} size={FACE_SIZE} />
    </span>
  ) : (
    <ForemanAvatar size={FACE_SIZE} heat={heat} />
  );
}

/** A reply with nothing in it yet: the face, the dots, and what the foreman is up to. */
export function Working({ accent, text, startedAt, ...speaker }: Speaker & { accent: string; text: string; startedAt?: number }) {
  return (
    <div className="working">
      <Face {...speaker} />
      <Dots color={accent} />
      {text}
      {startedAt !== undefined && <LiveClock startedAt={startedAt} />}
    </div>
  );
}
