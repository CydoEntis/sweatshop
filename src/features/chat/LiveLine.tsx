import { useEffect, useRef, useState } from "react";
import { Dots } from "../../shared/ui/Dots";
import { clock, liveWord } from "./liveStatus";

/** Ticks once a second while it's on screen. */
function useSecond(): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

/** How long the order has been running. Older saves have no start, so it counts from when this window saw it. */
function useSince(startedAt: number | undefined): number {
  const seen = useRef(Date.now());
  return useSecond() - (startedAt ?? seen.current);
}

/** The clock alone, for the first moments before the foreman has said anything. */
export function LiveClock({ startedAt }: { startedAt?: number }) {
  const since = useSince(startedAt);
  return since >= 5000 ? <span className="live-time mono">{clock(since)}</span> : null;
}

/**
 * Shown on a reply while it's still being worked on. A long job can go a while without printing
 * anything, so this keeps proving it's alive: a word that changes, how long it's been, and the last thing it did.
 */
export function LiveStatus({ accent, startedAt, step }: { accent: string; startedAt?: number; step?: string }) {
  const since = useSince(startedAt);
  const word = liveWord(startedAt ?? 0, since);
  return (
    <span className="live" role="status">
      <Dots color={accent} />
      <span key={word} className="live-word">
        {word}…
      </span>
      <span className="live-time mono">{clock(since)}</span>
      {step && (
        <span className="live-step mono ellipsis" title={step}>
          {step}
        </span>
      )}
    </span>
  );
}
