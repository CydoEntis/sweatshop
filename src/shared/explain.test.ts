import { describe, expect, it } from "vitest";
import { explain, sentence } from "./explain";

const said = (raw: string) => explain(raw)?.text;

describe("explain", () => {
  it.each([
    ["Invalid API key · Please run /login", "The agent isn't signed in."],
    ['{"type":"error","error":{"type":"overloaded_error"}}', "The agent's servers are overloaded."],
    ["Claude AI usage limit reached|1766300000", "You've hit your plan's usage limit."],
    ["Failed to execute 'setItem' on 'Storage': Setting the value of 'sweatshop.floor.v3' exceeded the quota.", "Sweatshop's storage is full."],
    ["can't write /home/x/a.png: No space left on device (os error 28)", "The disk is full."],
    ["dev@box: Permission denied (publickey).", "The machine refused your ssh login."],
    ["Host key verification failed.", "ssh doesn't trust this machine's key yet."],
    ["couldn't run git: No such file or directory (os error 2)", "Git isn't installed, or Sweatshop can't find it."],
    ["fatal: not a git repository (or any of the parent directories): .git", "That folder isn't a git repository."],
    ["couldn't clone: remote: Repository not found.", "GitHub wouldn't hand over that repository."],
    ["fatal: unable to access 'https://github.com/a/b.git/': Could not resolve host: github.com", "Can't reach the internet."],
    ["lost the Sweatshop service: connection reset", "Sweatshop's background service stopped."],
    ["can't open the folder C:\\dev\\gone: The system cannot find the path specified. (os error 3)", "A file or folder Sweatshop needs isn't there."],
    ["can't write C:\\Windows\\x: Access is denied. (os error 5)", "Sweatshop isn't allowed to open that file or folder."],
    ["box didn't answer in time", "It took too long to answer."],
  ])("%s", (raw, text) => expect(said(raw)).toBe(text));

  it("leaves errors it doesn't know to their own words", () => {
    expect(explain("couldn't find `claude`. Install Claude Code first.")).toBeUndefined();
  });

  it("starts a sentence", () => {
    expect(sentence("couldn't clone: fatal")).toBe("Couldn't clone: fatal");
    expect(sentence("scp: /home/a: gone")).toBe("scp: /home/a: gone");
    expect(sentence("")).toBe("");
  });
});
