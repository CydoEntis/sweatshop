import { useState } from "react";
import { readSave, writeSave } from "../../shared/saves";
import { ICON, Stroke } from "../../shared/ui/Icons";

const KEY = "sweatshop.factory.explained";

/** The line in plain words, one step a line, in the order a ticket meets them. */
export const STEPS = [
  { name: "Tickets go in", says: "Pick them from your tracker, paste ids or links, or write one." },
  { name: "Intake", says: "reads each ticket, accepts or turns it down, and rates its risk." },
  { name: "Plan", says: "writes how it'll be done. A high-risk plan waits for your OK." },
  { name: "Build", says: "works in its own copy of the repo, runs your checks, then opens a draft pull request." },
  { name: "Review", says: "a code reviewer reads every change, plus UI or security reviewers when Intake flags them. It can send the work back to Build up to 2 times." },
  { name: "Sign-off", says: "looks once more and marks the pull request ready." },
  { name: "You merge", says: "Sweatshop never merges. Anything that needs you lands in Waiting on you." },
] as const;

/** Whether the boss has closed the explanation yet: once closed, it only opens when asked for. */
export function useExplained() {
  const [seen, setSeen] = useState(() => readSave(KEY) === "1");
  const [open, setOpen] = useState(false);
  return {
    /** Shows until closed the first time, then only when asked for. */
    shown: open || !seen,
    open: () => setOpen(true),
    close: () => {
      setOpen(false);
      if (seen) return;
      setSeen(true);
      writeSave(KEY, "1");
    },
  };
}

/** What happens next, told once on the floor after a factory starts, and again on request. */
export function WhatNext({ onClose }: { onClose: () => void }) {
  return (
    <section className="fx-next" aria-label="What happens next">
      <header className="row gap8">
        <Stroke d={ICON.factory} size={15} width={2} />
        <strong className="grow">What happens next</strong>
        <button type="button" className="icon-btn" aria-label="Close the explanation" title="Got it" onClick={onClose}>
          <Stroke d={ICON.close} size={13} width={2.4} />
        </button>
      </header>
      <ol className="fx-next-steps">
        {STEPS.map((s) => (
          <li key={s.name}>
            <b>{s.name}</b> <span className="dim">{s.says}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
