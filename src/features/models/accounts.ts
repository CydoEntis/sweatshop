import type { Account, Accounts } from "../../shared/api";
import { isMac } from "../../shared/keys";

/** How to get each program Sweatshop drives, and how to sign it in. */
export const HOW_TO: Record<keyof Accounts, { name: string; install: string; signIn: string }> = {
  claude: { name: "Claude Code", install: "npm install -g @anthropic-ai/claude-code", signIn: "claude auth login" },
  codex: { name: "Codex (ChatGPT)", install: "npm install -g @openai/codex", signIn: "codex login" },
  github: { name: "GitHub CLI", install: isMac ? "brew install gh" : "winget install GitHub.cli", signIn: "gh auth login" },
};

export type AccountState = "checking" | "missing" | "in" | "out" | "unknown";

/** Where a program stands: "unknown" is installed, but it couldn't say whether it's signed in. */
export function accountState(account?: Account): AccountState {
  if (!account) return "checking";
  if (!account.installed) return "missing";
  if (account.signedIn) return "in";
  return account.signedIn === false ? "out" : "unknown";
}

/** How each state reads on a program's pill, and its colour. */
export const ACCOUNT_PILL: Record<AccountState, { text: string; color: string }> = {
  checking: { text: "Checking…", color: "#857B6F" },
  missing: { text: "Not installed", color: "#FF6B57" },
  in: { text: "Signed in", color: "#6FD6A8" },
  out: { text: "Signed out", color: "#FF9F1C" },
  unknown: { text: "Installed", color: "#B3A899" },
};

/** An agent that can take orders, as far as Sweatshop can tell. */
export const canWork = (account?: Account) => ["in", "unknown"].includes(accountState(account));
