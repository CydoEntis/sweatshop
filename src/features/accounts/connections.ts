import { readSave, writeSave } from "../../shared/saves";

export type ConnectTracker = "github" | "linear" | "plane";
export type KeyedConnection = Exclude<ConnectTracker, "github">;

/** What Sweatshop remembers about a keyed tracker beyond its key (which lives in the keychain). */
export type Scope = { who?: string; address?: string; workspace?: string; off: string[] };
type Scopes = Partial<Record<KeyedConnection, Scope>>;

const SCOPE_KEY = "sweatshop.connections.v1";

export const NAMES: Record<ConnectTracker, string> = { github: "GitHub", linear: "Linear", plane: "Plane" };
export const UNITS: Record<KeyedConnection, { one: string; many: string }> = {
  linear: { one: "team", many: "teams" },
  plane: { one: "project", many: "projects" },
};

export function parseScopes(text: string | null): Scopes {
  try {
    const found: unknown = JSON.parse(text ?? "{}");
    return found && typeof found === "object" ? (found as Scopes) : {};
  } catch {
    return {};
  }
}

export const readScope = (tracker: KeyedConnection): Scope => ({ off: [], ...parseScopes(readSave(SCOPE_KEY))[tracker] });

export function writeScope(tracker: KeyedConnection, scope: Scope | undefined) {
  const all = parseScopes(readSave(SCOPE_KEY));
  if (scope) all[tracker] = scope;
  else delete all[tracker];
  writeSave(SCOPE_KEY, JSON.stringify(all));
}

/** The ids switched off, with this one flipped. */
export const toggleOff = (off: string[], id: string) => (off.includes(id) ? off.filter((o) => o !== id) : [...off, id]);

/** A connection needs at least one team or project left on. */
export const canFinish = (ids: string[], off: string[]) => ids.some((id) => !off.includes(id));

/** The teams or projects Sweatshop may read: all but the ones switched off. */
export const readable = <T,>(items: T[], off: string[], idOf: (item: T) => string) => items.filter((i) => !off.includes(idOf(i)));

/** The settings row's second line: who it is connected as, or what it needs. */
export function rowLine(tracker: ConnectTracker, connected: boolean, who?: string): string {
  if (connected) return who ? `Connected as ${who}` : "Connected";
  if (tracker === "github") return "Needs the GitHub CLI signed in";
  if (tracker === "linear") return "Needs a personal API key";
  return "Needs an address, workspace and token";
}
