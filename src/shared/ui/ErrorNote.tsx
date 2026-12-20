import { useState } from "react";
import { explain, sentence } from "../explain";
import { reportError } from "../problems";
import { ICON, Stroke } from "./Icons";

/** Past this a raw error is clipped on screen, and its full text moves under Details. */
const SHORT_CHARS = 160;
const COPIED_MS = 1400;

const firstLine = (text: string) => text.split("\n").find((l) => l.trim())?.trim() ?? text;

/** What went wrong in plain words when the error is a known one, and the raw text under Details. */
/** `copy` off when the error sits in a card with its own copy button. */
export function ErrorBody({ text, lead, copy = true }: { text: string; lead?: string; copy?: boolean }) {
  const plain = explain(text);
  const raw = firstLine(text);
  const say = plain ? (lead ? `${lead}. ${plain.text}` : plain.text) : lead ? `${lead}: ${raw}` : sentence(raw);
  const more = Boolean(plain) || text.trim() !== raw || raw.length > SHORT_CHARS;
  return (
    <>
      <span className="error-say">{say}</span>
      {plain?.hint && <span className="error-hint">{plain.hint}</span>}
      {more && <ErrorDetails text={text} copy={copy} />}
    </>
  );
}

function ErrorDetails({ text, copy }: { text: string; copy: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <span className="error-tools">
        <button type="button" className="error-more" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? "Hide details" : "Details"}
        </button>
        {copy && <CopyButton text={text} label="Copy the error" />}
      </span>
      {open && <pre className="error-raw mono">{text}</pre>}
    </>
  );
}

export function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  const copy = () =>
    navigator.clipboard.writeText(text).then(
      () => {
        setCopied(true);
        setTimeout(() => setCopied(false), COPIED_MS);
      },
      (e: unknown) => reportError("Couldn't copy", e),
    );
  return (
    <button type="button" className={`error-copy${copied ? " done" : ""}`} aria-label={label} title={copied ? "Copied" : label} onClick={() => void copy()}>
      <Stroke d={copied ? "M5 12l5 5 9-10" : ICON.copy} size={13} />
    </button>
  );
}

/** An error shown where it happened, in place of a bare line of red text. */
export function ErrorNote({ text, lead, className }: { text: string; lead?: string; className?: string }) {
  return (
    <div className={`error-note${className ? ` ${className}` : ""}`} role="alert">
      <ErrorBody text={text} lead={lead} />
    </div>
  );
}
