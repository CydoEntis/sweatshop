import { commandParts, codeKind, tokenizeLog } from "./inlineCode";
import { splitPath } from "./fileKind";

/** Inline code with its parts coloured by what they are: a path's folder quiet and its file bright, a command's program and flags, a link, a constant. */
export function InlineCode({ text }: { text: string }) {
  const kind = codeKind(text);
  return (
    <code className={`mono md-code ic-${kind}`}>
      {kind === "path" ? (
        <PathText path={text} />
      ) : kind === "url" ? (
        <span className="hljs-title">{text}</span>
      ) : kind === "const" ? (
        <span className="hljs-number">{text}</span>
      ) : kind === "command" ? (
        commandParts(text).map((p, i) => (
          <span key={i} className={p.kind === "cmd" ? "hljs-keyword" : p.kind === "flag" ? "hljs-attr" : undefined}>
            {p.text}
          </span>
        ))
      ) : (
        text
      )}
    </code>
  );
}

function PathText({ path }: { path: string }) {
  const { dir, name } = splitPath(path);
  return (
    <>
      {dir && <span className="ic-dir">{dir}</span>}
      <span className="hljs-attr">{name}</span>
    </>
  );
}

/** Error or log text with its paths, links, quoted names, failure words and numbers coloured. */
export function LogText({ text }: { text: string }) {
  return (
    <>
      {tokenizeLog(text).map((t, i) =>
        t.kind === "text" ? (
          t.text
        ) : (
          <span key={i} className={t.kind === "path" ? "hljs-attr" : t.kind === "url" ? "hljs-title" : t.kind === "quote" ? "hljs-string" : t.kind === "bad" ? "log-bad" : "hljs-number"}>
            {t.text}
          </span>
        ),
      )}
    </>
  );
}
