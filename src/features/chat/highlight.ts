import hljs from "highlight.js/lib/core";
import bash from "highlight.js/lib/languages/bash";
import c from "highlight.js/lib/languages/c";
import cpp from "highlight.js/lib/languages/cpp";
import csharp from "highlight.js/lib/languages/csharp";
import css from "highlight.js/lib/languages/css";
import diff from "highlight.js/lib/languages/diff";
import dockerfile from "highlight.js/lib/languages/dockerfile";
import dos from "highlight.js/lib/languages/dos";
import go from "highlight.js/lib/languages/go";
import ini from "highlight.js/lib/languages/ini";
import java from "highlight.js/lib/languages/java";
import javascript from "highlight.js/lib/languages/javascript";
import json from "highlight.js/lib/languages/json";
import kotlin from "highlight.js/lib/languages/kotlin";
import lua from "highlight.js/lib/languages/lua";
import makefile from "highlight.js/lib/languages/makefile";
import markdown from "highlight.js/lib/languages/markdown";
import php from "highlight.js/lib/languages/php";
import powershell from "highlight.js/lib/languages/powershell";
import python from "highlight.js/lib/languages/python";
import ruby from "highlight.js/lib/languages/ruby";
import rust from "highlight.js/lib/languages/rust";
import scss from "highlight.js/lib/languages/scss";
import sql from "highlight.js/lib/languages/sql";
import swift from "highlight.js/lib/languages/swift";
import typescript from "highlight.js/lib/languages/typescript";
import xml from "highlight.js/lib/languages/xml";
import yaml from "highlight.js/lib/languages/yaml";

const LANGUAGES = { bash, c, cpp, csharp, css, diff, dockerfile, dos, go, ini, java, javascript, json, kotlin, lua, makefile, markdown, php, powershell, python, ruby, rust, scss, sql, swift, typescript, xml, yaml };
for (const [name, lang] of Object.entries(LANGUAGES)) hljs.registerLanguage(name, lang);
// Fence names agents write that the languages above don't list themselves.
hljs.registerAliases(["tsx", "mts"], { languageName: "typescript" });
hljs.registerAliases(["jsx", "mjs"], { languageName: "javascript" });
hljs.registerAliases(["toml"], { languageName: "ini" });
hljs.registerAliases(["shell", "sh", "zsh", "console"], { languageName: "bash" });
hljs.registerAliases(["luau"], { languageName: "lua" });

/** Whether `lang` (a name or a fence alias like "ts") can be highlighted. */
export const canHighlight = (lang: string | undefined): lang is string => Boolean(lang && hljs.getLanguage(lang));

/**
 * The code as HTML with a span per token. highlight.js escapes the code itself, so the result
 * holds no markup from it and is safe to set as HTML. Unknown languages get plain escaped text.
 */
export function highlightHtml(code: string, lang: string | undefined): string {
  if (!canHighlight(lang)) return escapeHtml(code);
  const key = `${lang}\0${code}`;
  const known = CACHE.get(key);
  if (known !== undefined) {
    CACHE.delete(key);
    CACHE.set(key, known);
    return known;
  }
  const html = hljs.highlight(code, { language: lang, ignoreIllegals: true }).value;
  CACHE.set(key, html);
  if (CACHE.size > CACHE_MAX) CACHE.delete(CACHE.keys().next().value!);
  return html;
}

/** Streaming redraws the same finished code block on every word that follows it; highlighting it again each time was the biggest cost of a long reply. */
const CACHE = new Map<string, string>();
const CACHE_MAX = 400;

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
}
