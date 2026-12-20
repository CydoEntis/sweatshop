import { useEffect, useRef, useState } from "react";
import { highlightHtml } from "../lib/highlight";
import { parseMarkdown, type Block, type Inline } from "../lib/markdown";

/** How long a copy button says "Copied". */
const COPIED_MS = 1200;

/** An agent's Markdown, drawn as real headings, lists, tables and code. Links copy their address: the app never navigates away. */
export function Markdown({ text, onCopied }: { text: string; onCopied?: (what: string) => void }) {
  return (
    <div className="md">
      <Blocks blocks={parseMarkdown(text)} onCopied={onCopied} />
    </div>
  );
}

function Blocks({ blocks, onCopied }: { blocks: Block[]; onCopied?: (what: string) => void }) {
  return (
    <>
      {blocks.map((b, i) => (
        <BlockView key={i} b={b} onCopied={onCopied} />
      ))}
    </>
  );
}

function BlockView({ b, onCopied }: { b: Block; onCopied?: (what: string) => void }) {
  switch (b.k) {
    case "p":
      return (
        <p className="md-p">
          <Inlines parts={b.kids} onCopied={onCopied} />
        </p>
      );
    case "h":
      return (
        <div className={`md-h md-h${Math.min(b.level, 4)}`} role="heading" aria-level={b.level}>
          <Inlines parts={b.kids} onCopied={onCopied} />
        </div>
      );
    case "hr":
      return <hr className="md-hr" />;
    case "code":
      return b.lang === "assign" ? <Assignment text={b.text} /> : <CodeBlock lang={b.lang} text={b.text} />;
    case "quote":
      return (
        <blockquote className="md-quote">
          <Blocks blocks={b.blocks} onCopied={onCopied} />
        </blockquote>
      );
    case "list": {
      const items = b.items.map((it, i) => (
        <li key={i} className={it.task !== undefined ? "md-task" : undefined}>
          {it.task !== undefined && <span className={`md-box${it.task ? " on" : ""}`} aria-label={it.task ? "Done" : "Not done"} />}
          <Inlines parts={it.kids} onCopied={onCopied} />
          {it.blocks.length > 0 && <Blocks blocks={it.blocks} onCopied={onCopied} />}
        </li>
      ));
      return b.ordered ? (
        <ol className="md-list" start={b.start}>
          {items}
        </ol>
      ) : (
        <ul className="md-list">{items}</ul>
      );
    }
    case "table":
      return (
        <div className="md-table-wrap">
          <table className="md-table">
            <thead>
              <tr>
                {b.head.map((h, c) => (
                  <th key={c} style={{ textAlign: b.align[c] }}>
                    <Inlines parts={h} onCopied={onCopied} />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {b.rows.map((row, r) => (
                <tr key={r}>
                  {row.map((cell, c) => (
                    <td key={c} style={{ textAlign: b.align[c] }}>
                      <Inlines parts={cell} onCopied={onCopied} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
  }
}

function Inlines({ parts, onCopied }: { parts: Inline[]; onCopied?: (what: string) => void }) {
  return (
    <>
      {parts.map((p, i) => {
        switch (p.k) {
          case "text":
            return <span key={i}>{p.text}</span>;
          case "code":
            return (
              <code key={i} className="mono md-code">
                {p.text}
              </code>
            );
          case "b":
            return (
              <strong key={i}>
                <Inlines parts={p.kids} onCopied={onCopied} />
              </strong>
            );
          case "i":
            return (
              <em key={i}>
                <Inlines parts={p.kids} onCopied={onCopied} />
              </em>
            );
          case "s":
            return (
              <s key={i}>
                <Inlines parts={p.kids} onCopied={onCopied} />
              </s>
            );
          case "link":
            return (
              <button
                key={i}
                type="button"
                className="md-link"
                title={`${p.href} (click to copy)`}
                onClick={() =>
                  void navigator.clipboard.writeText(p.href).then(
                    () => onCopied?.("Link copied"),
                    () => onCopied?.("Couldn't copy the link"),
                  )
                }
              >
                <Inlines parts={p.kids} onCopied={onCopied} />
              </button>
            );
        }
      })}
    </>
  );
}

/** A PM bot handing a task to a bot on its team (see lib/team.ts), drawn as a hand-off instead of code. */
function Assignment({ text }: { text: string }) {
  const to = /^\s*to\s*:\s*(.+)$/im.exec(text)?.[1]?.trim() ?? "?";
  const task = /^\s*task\s*:\s*([\s\S]+)$/im.exec(text)?.[1]?.trim() ?? text.trim();
  return (
    <div className="md-assign">
      <b>→ {to}</b>
      <span>{task}</span>
    </div>
  );
}

function CodeBlock({ lang, text }: { lang: string; text: string }) {
  const [copied, setCopied] = useState<"yes" | "no">();
  const timer = useRef<number>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const copy = () => {
    const done = (how: "yes" | "no") => {
      setCopied(how);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setCopied(undefined), COPIED_MS);
    };
    navigator.clipboard.writeText(text).then(
      () => done("yes"),
      () => done("no"),
    );
  };
  return (
    <div className="md-pre">
      <div className="md-pre-head">
        <span className="mono">{lang || "text"}</span>
        <button type="button" className={`md-copy${copied === "yes" ? " ok" : ""}`} onClick={copy}>
          {copied === "yes" ? "Copied" : copied === "no" ? "Couldn't copy" : "Copy"}
        </button>
      </div>
      {/* highlightHtml escapes the code: only its own token spans are markup. */}
      <pre className="mono" dangerouslySetInnerHTML={{ __html: highlightHtml(text, lang) }} />
    </div>
  );
}
