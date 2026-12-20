import { useState } from "react";
import { readLogs } from "../../shared/api";
import { reportError } from "../../shared/problems";
import type { UpdateChannel } from "../../shared/types";
import { MARK } from "../../shared/ui/Brand";
import type { Updates } from "../updates/useUpdates";
import { Label, Row } from "./controls";
import { ErrorNote } from "../../shared/ui/ErrorNote";

const CHANNELS: { id: UpdateChannel; name: string; desc: string }[] = [
  { id: "stable", name: "Stable", desc: "Releases, when they're ready." },
  { id: "nightly", name: "Nightly", desc: "The latest code, built each night it changed. Less tested." },
];
const MINUTE_MS = 60_000;
/** The bar's width before the download says how big it is. */
const UNKNOWN_PCT = 8;

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** How long ago, in words, for "checked 5 minutes ago". */
export function sinceText(at: number, now: number): string {
  const mins = Math.floor((now - at) / MINUTE_MS);
  if (mins < 1) return "just now";
  if (mins < 60) return `${plural(mins, "minute")} ago`;
  return `${plural(Math.floor(mins / 60), "hour")} ago`;
}

function statusText({ checking, offer, error, checkedAt }: Updates): string {
  if (checking) return "Checking for updates…";
  if (offer) return `Version ${offer.version} is ready to install`;
  if (error) return "Couldn't check for updates";
  return checkedAt ? "You're up to date" : "Not checked yet";
}

export function UpdatesPanel({ updates, working, channel, onChannel }: { updates: Updates; working: number; channel: UpdateChannel; onChannel: (c: UpdateChannel) => void }) {
  const { offer, error } = updates;
  return (
    <div className="col gap12">
      <div className={`update-hero${offer ? " ready" : ""}`}>
        <img className="update-mark" src={MARK} alt="" draggable={false} />
        <span className="col gap4 grow minw0">
          <span className="row gap8 wrap">
            <span className="disp it update-name">Sweatshop</span>
            <span className="mono update-ver">{updates.version ?? "…"}</span>
            <span className={`update-channel ${channel}`}>{CHANNELS.find((c) => c.id === channel)?.name}</span>
          </span>
          <span className={`update-status${offer ? " ready" : error ? " err" : ""}`}>{statusText(updates)}</span>
          {updates.checkedAt && !updates.checking && <span className="tiny dim2">Checked {sinceText(updates.checkedAt, Date.now())}. Sweatshop checks again every hour.</span>}
        </span>
        <button type="button" className="btn-quiet" disabled={updates.checking || Boolean(updates.installing)} onClick={() => void updates.check()}>
          {updates.checking ? "Checking…" : "Check now"}
        </button>
      </div>
      {error && <ErrorNote className="small update-error" text={error} />}
      {offer && <UpdateOffer updates={updates} working={working} />}
      <Label>Update channel</Label>
      <div className="channel-picks" role="radiogroup" aria-label="Update channel">
        {CHANNELS.map((c) => (
          <button key={c.id} type="button" role="radio" aria-checked={channel === c.id} className={`channel-pick${channel === c.id ? " on" : ""}`} onClick={() => onChannel(c.id)}>
            <span className="opt-dot" aria-hidden />
            <span className="col gap2">
              <span className="strong">{c.name}</span>
              <span className="small dim">{c.desc}</span>
            </span>
          </button>
        ))}
      </div>
      <Label>Problems</Label>
      <Row title="Copy the log" desc="What went wrong lately, from the window and the background service, ready to paste into a bug report. Tokens are hidden.">
        <CopyLog />
      </Row>
    </div>
  );
}

const COPIED_MS = 1600;

function CopyLog() {
  const [copied, setCopied] = useState(false);
  const copy = () =>
    readLogs()
      .then((text) => navigator.clipboard.writeText(text))
      .then(
        () => {
          setCopied(true);
          setTimeout(() => setCopied(false), COPIED_MS);
        },
        (e: unknown) => reportError("Couldn't copy the log", e),
      );
  return (
    <button type="button" className="btn-quiet small-btn" onClick={() => void copy()}>
      {copied ? "Copied" : "Copy log"}
    </button>
  );
}

function UpdateOffer({ updates, working }: { updates: Updates; working: number }) {
  const { offer, installing } = updates;
  if (!offer) return null;
  const pct = installing?.total ? Math.round((100 * installing.done) / installing.total) : undefined;
  return (
    <div className="update-offer col gap8">
      <span className="strong">What's new in {offer.version}</span>
      {offer.notes ? <span className="small dim update-notes">{offer.notes}</span> : <span className="small dim2">No notes for this one.</span>}
      {working > 0 && !installing && (
        <span className="small err">
          {working} {working === 1 ? "chat is" : "chats are"} working. Restarting stops {working === 1 ? "it" : "them"}.
        </span>
      )}
      {installing && (
        <span className="update-bar" aria-hidden>
          <span style={{ width: `${pct ?? UNKNOWN_PCT}%` }} />
        </span>
      )}
      <button type="button" className="btn-cream update-go" disabled={Boolean(installing)} onClick={() => void updates.install()}>
        {installing ? (pct != null ? `Downloading… ${pct}%` : "Downloading…") : "Install and restart"}
      </button>
    </div>
  );
}
