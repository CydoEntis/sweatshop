import { useCallback, useEffect, useRef, useState } from "react";
import { accounts, errorText, factoryTicketsTry, factoryTrackerCheck, trackerKeys, trackerKeySave } from "../../shared/api";
import { folderName } from "../../shared/format";
import { sourceOf, TRACKERS, type Form } from "./setupForm";

/** Whether setup can read the tickets: checking, yes (with what it found), or no (with the fix). */
export type Reach = { state: "checking" } | { state: "ok"; text: string } | { state: "off"; text: string; fix?: string; copy?: string };

const GH_LOGIN = "gh auth login";
const trackerName = (form: Form) => TRACKERS.find((t) => t.value === form.tracker)?.name ?? form.tracker;
const counted = (n: number, more: boolean, one: string) => `${n}${more ? "+" : ""} open ${one}${n === 1 && !more ? "" : "s"}`;

/** Where in the tracker the tickets are listed from, for the line that says what was found. */
function placeOf(form: Form): string {
  if (form.tracker === "github") return folderName(form.repo);
  if (form.tracker === "plane") return `project ${form.project.trim()}`;
  return form.project.trim() ? `team ${form.project.trim()}` : "every team";
}

async function listed(form: Form, one: string): Promise<Reach> {
  const found = await factoryTicketsTry(form.repo, { tracker: form.tracker, project: form.project.trim() || null, workspace: form.workspace.trim() || null, planeUrl: form.planeUrl.trim() || null });
  if (form.tracker === "files" && found.count === 0) return { state: "ok", text: "No tickets yet. Add one .md file per ticket to .factory/tickets/." };
  return { state: "ok", text: `Found ${counted(found.count, found.more, one)} in ${form.tracker === "files" ? ".factory/tickets/" : placeOf(form)}.` };
}

/** Saves a key typed into setup first, so the check reads with it. */
async function reach(form: Form, key: string): Promise<Reach> {
  if (form.tracker === "files") return listed(form, "ticket");
  if (form.tracker === "github") {
    const a = await accounts();
    if (!a.github.signedIn) return { state: "off", text: "The GitHub CLI isn't signed in.", fix: "Run this in a terminal, then check again:", copy: GH_LOGIN };
    return listed(form, "issue");
  }
  const name = trackerName(form);
  if (form.tracker === "plane" && (!form.planeUrl.trim() || !form.workspace.trim() || !form.project.trim())) return { state: "off", text: "Fill in the address, workspace and project." };
  if (key.trim()) await trackerKeySave(form.tracker, key.trim(), form.tracker === "plane" ? form.planeUrl.trim() : undefined);
  else if (!(await trackerKeys()).includes(form.tracker)) {
    if (form.provider === "claude" && (await factoryTrackerCheck(form.repo, form.tracker))) return { state: "ok", text: `The agent reads ${name} through its own connection.` };
    return { state: "off", text: `Add your ${name} API key.`, fix: "It's kept in the OS keychain, never in a file." };
  }
  return listed(form, "ticket");
}

/**
 * The live check behind the tickets step: it runs when the source is picked and when asked
 * again, and only counts as passed for the source it was run on.
 */
export function useTicketReach(form: Form) {
  const [result, setResult] = useState<Reach>({ state: "checking" });
  const [checkedFor, setCheckedFor] = useState("");
  const latest = useRef(form);
  latest.current = form;
  const run = useRef(0);

  const check = useCallback((key = "") => {
    const f = latest.current;
    const id = ++run.current;
    setResult({ state: "checking" });
    setCheckedFor(sourceOf(f));
    reach(f, key)
      .catch((e: unknown): Reach => ({ state: "off", text: errorText(e) }))
      .then((r) => id === run.current && setResult(r));
  }, []);

  // Picking a repo or a tracker checks straight away; typed fields wait for Check again.
  useEffect(() => {
    if (form.repo) check();
  }, [check, form.repo, form.tracker]);

  const fresh = checkedFor === sourceOf(form);
  return { reach: fresh ? result : ({ state: "off", text: "Changed since the last check." } as Reach), ok: fresh && result.state === "ok", check };
}
