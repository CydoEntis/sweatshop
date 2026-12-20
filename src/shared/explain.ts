/**
 * Plain words for the failures people actually hit. Errors arrive as whatever ssh, git, the agent
 * or the system printed; the raw text stays available as details, this is only the first line.
 */
export type Explained = { text: string; hint?: string };

type Rule = Explained & { test: RegExp };

/** First match wins, so the narrow rules come before the broad ones they overlap. */
const RULES: Rule[] = [
  {
    test: /not logged in|please run \/login|invalid api key|authentication_error|oauth token (has )?expired|run `?codex login|login required/i,
    text: "The agent isn't signed in.",
    hint: "Open a terminal and sign in (run claude, or codex login for Codex), then send it again.",
  },
  { test: /overloaded_error|\b529\b|overloaded/i, text: "The agent's servers are overloaded.", hint: "Wait a minute and send it again." },
  {
    test: /usage limit|rate.?limit|exceeded your current quota|too many requests|\b429\b/i,
    text: "You've hit your plan's usage limit.",
    hint: "Wait for it to reset, or switch to the other agent.",
  },
  { test: /quotaexceedederror|the quota has been exceeded|exceeded the quota/i, text: "Sweatshop's storage is full.", hint: "Close old projects and chats you don't need to make room." },
  { test: /no space left on device|os error (28|112)\b|disk (is )?full/i, text: "The disk is full.", hint: "Free up some space, then try again." },
  {
    test: /permission denied \(publickey|permission denied, please try again|too many authentication failures/i,
    text: "The machine refused your ssh login.",
    hint: "Check your key works with ssh in a terminal (ssh-add loads it), then try again.",
  },
  {
    test: /host key verification failed|remote host identification has changed/i,
    text: "ssh doesn't trust this machine's key yet.",
    hint: "Connect once with ssh in a terminal and accept the key, then try again.",
  },
  {
    test: /couldn't run git: .*(os error 2\b|not found|cannot find)|git: (command )?not found|'git' is not recognized/i,
    text: "Git isn't installed, or Sweatshop can't find it.",
    hint: "Install it from git-scm.com, then restart Sweatshop.",
  },
  { test: /not a git repository/i, text: "That folder isn't a git repository.", hint: "Pick a folder that uses git, or run git init in it." },
  {
    test: /repository not found|could not read username|authentication failed for/i,
    text: "GitHub wouldn't hand over that repository.",
    hint: "Check the address. For a private one, sign in with gh auth login first.",
  },
  {
    test: /could not resolve host|temporary failure in name resolution|network is unreachable|no such host is known|failed to lookup address|dns error/i,
    text: "Can't reach the internet.",
    hint: "Check your connection, then try again.",
  },
  {
    test: /(lost|couldn't reach|couldn't start) the sweatshop service|the sweatshop service didn't answer/i,
    text: "Sweatshop's background service stopped.",
    hint: "Restart Sweatshop. Your projects and chats are kept.",
  },
  {
    test: /no such file or directory|os error [23]\b|cannot find the (path|file) specified|is not a folder|can't open the folder/i,
    text: "A file or folder Sweatshop needs isn't there.",
    hint: "It may have been moved or deleted. Pick it again.",
  },
  {
    test: /permission denied|access is denied|operation not permitted|os error (5|13)\b/i,
    text: "Sweatshop isn't allowed to open that file or folder.",
    hint: "Check its permissions, or use a folder inside your own user folder.",
  },
  { test: /didn't answer in time|timed out|\btimeout\b/i, text: "It took too long to answer.", hint: "Check the machine and the connection, then try again." },
];

export const explain = (raw: string): Explained | undefined => RULES.find((r) => r.test.test(raw));

/**
 * Sweatshop's own errors are written in lower case ("couldn't clone: …"); on screen they start a
 * sentence. A tool's name or a path at the start ("scp: …", "/home/…") stays as it was written.
 */
export const sentence = (text: string) => (/^[a-z][a-z']* /.test(text) ? text.charAt(0).toUpperCase() + text.slice(1) : text);
