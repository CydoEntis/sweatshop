/**
 * A small mark beside the name of a part of the app that works but isn't finished yet: the boss
 * should expect its screens and settings to change.
 */
export function Experimental({ compact }: { compact?: boolean }) {
  return (
    <span className={`exp-badge${compact ? " compact" : ""}`} title="This works, but it isn't finished: how it looks and what it asks may still change.">
      Experimental
    </span>
  );
}
