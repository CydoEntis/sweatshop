import { useRef, useState, type ReactNode } from "react";
import { save as saveDialog } from "@tauri-apps/plugin-dialog";
import { TIER_POINTS, type Achievement } from "./achievements";
import { openShare, saveCard } from "../../shared/api";
import { drawCard, SHARE_SITES, shareText } from "./share";
import { MARK } from "../../shared/ui/Brand";
import { useClickAway } from "../../shared/ui/useClickAway";
import { Medal, TIER_COLOR, TIER_NAME } from "./Medal";
import { reportError } from "../../shared/problems";

/** How long a "Copied" or "Saved" note stays before the menu closes. */
const DONE_MS = 1400;
const CARD_MEDAL = 300;

/** Share an earned achievement: its card as a picture, the words, or a post on a social site. */
export function ShareButton({ a, at }: { a: Achievement; at: number }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState<string>();
  const box = useRef<HTMLSpanElement>(null);
  const medal = useRef<HTMLSpanElement>(null);
  const text = shareText(a, TIER_NAME[a.tier]);
  useClickAway(open, box, () => setOpen(false));

  const done = (words: string) => {
    setNote(words);
    window.setTimeout(() => {
      setNote(undefined);
      setOpen(false);
    }, DONE_MS);
  };
  const card = () =>
    drawCard({ a, tier: a.tier, tierName: TIER_NAME[a.tier], color: TIER_COLOR[a.tier], points: TIER_POINTS[a.tier], at, medalSvg: medal.current?.innerHTML ?? "", logo: MARK });
  const attempt = (job: () => Promise<string | undefined>) => () =>
    void job().then(
      (words) => words && done(words),
      (e: unknown) => reportError("Couldn't share the card", e),
    );

  const copyPicture = attempt(async () => {
    const png = await card();
    await navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
    return "Picture copied. Paste it into a post.";
  });
  const savePicture = attempt(async () => {
    const png = await card();
    const path = await saveDialog({ title: "Save the achievement card", defaultPath: `sweatshop-${a.id}.png`, filters: [{ name: "PNG picture", extensions: ["png"] }] });
    if (!path) return undefined;
    await saveCard(new Uint8Array(await png.arrayBuffer()), path);
    return "Saved.";
  });
  const copyWords = attempt(async () => {
    await navigator.clipboard.writeText(text);
    return "Words copied.";
  });
  const post = (site: (typeof SHARE_SITES)[number]) =>
    attempt(async () => {
      await openShare(site.url(text, `Unlocked "${a.name}" in Sweatshop`));
      return `Opened ${site.name}. Paste the picture in too.`;
    });

  return (
    <span className="share-wrap" ref={box}>
      <span ref={medal} hidden>
        <Medal tier={a.tier} size={CARD_MEDAL} />
      </span>
      <button type="button" className="share-btn" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        Share
      </button>
      {open && (
        <div className="pop-menu share-menu" role="menu" aria-label={`Share ${a.name}`}>
          <MenuItem onClick={copyPicture}>Copy the card as a picture</MenuItem>
          <MenuItem onClick={savePicture}>Save the card…</MenuItem>
          <MenuItem onClick={copyWords}>Copy the words</MenuItem>
          <span className="menu-gap" role="separator" />
          {SHARE_SITES.map((site) => (
            <MenuItem key={site.id} onClick={post(site)}>
              Post on {site.name}
            </MenuItem>
          ))}
          {note && <span className="share-note">{note}</span>}
        </div>
      )}
    </span>
  );
}

function MenuItem({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" role="menuitem" className="menu-item" onClick={onClick}>
      {children}
    </button>
  );
}
