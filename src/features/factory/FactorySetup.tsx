import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { useEffect, useState } from "react";
import { claudeModels, codexModels, errorText, factoryLine, factoryLineSave, factorySetup, factorySuggest, type Line, type LineView, type RepoView } from "../../shared/api";
import { folderName } from "../../shared/format";
import { reportError } from "../../shared/problems";
import type { Provider } from "../../shared/types";
import { Modal } from "../../shared/ui/Dialogs";
import { ErrorNote } from "../../shared/ui/ErrorNote";
import { ICON, Stroke } from "../../shared/ui/Icons";
import { Skeleton } from "../../shared/ui/Skeleton";
import { LineEditor } from "./LineEditor";
import { lineProblem, sameLine } from "./lineEdit";
import { blankForm, CHOOSE, DEFAULT_BRANCH, formOf, type Form } from "./setupForm";
import { ChecksSection, LimitsSection, PullsSection, RepoSection, TicketsSection } from "./SetupSections";

const SECTIONS = [
  { id: "repo", label: "Repo & agent", icon: ICON.repo, blurb: "The repo this factory works on, and the agent that works every station." },
  { id: "tickets", label: "Tickets", icon: ICON.ticket, blurb: "Where the tickets come from, and whether they can be read." },
  { id: "checks", label: "Checks", icon: ICON.tick, blurb: "Commands that get each job's copy of the repo ready, and prove a change works." },
  { id: "stations", label: "Stations", icon: ICON.factory, blurb: "Every ticket passes these stations in order. Pick who works each one." },
  { id: "limits", label: "Limits & safety", icon: ICON.shield, blurb: "How much runs at once, what it may spend, and when it stops to ask you." },
  { id: "prs", label: "Pull requests", icon: ICON.pull, blurb: "What finished work looks like. The factory only opens drafts: you review and merge." },
] as const;
type Section = (typeof SECTIONS)[number]["id"];

/** One repo, one line: where tickets come from, the checks, who works it and how much it may spend. */
export function FactorySetup({
  repos,
  start,
  folders,
  agent,
  budget,
  onSaved,
  onClose,
}: {
  repos: RepoView[];
  /** The repo to open on, when there is one. */
  start?: string;
  /** This computer's project folders, to pick from. */
  folders: string[];
  agent: Provider;
  budget: number | null;
  onSaved: (repo: string, budget: number | null) => void;
  onClose: () => void;
}) {
  const known = repos.find((r) => r.settings.path === start) ?? (start ? undefined : repos[0]);
  const [form, setForm] = useState<Form>(known ? formOf(known) : blankForm(start ?? "", agent));
  const [daily, setDaily] = useState(budget ?? 0);
  const [models, setModels] = useState<{ id: string; name: string }[]>([]);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [section, setSection] = useState<Section>("repo");
  const [lineView, setLineView] = useState<LineView>();
  const [line, setLine] = useState<Line>();
  const set = (patch: Partial<Form>) => setForm((f) => ({ ...f, ...patch }));
  const existing = repos.find((r) => r.settings.path === form.repo);

  useEffect(() => {
    let live = true;
    setLineView(undefined);
    setLine(undefined);
    if (!form.repo) return;
    factoryLine(form.repo)
      .then((v) => {
        if (!live) return;
        setLineView(v);
        setLine(v.line);
      })
      .catch((e: unknown) => live && setProblem(errorText(e)));
    return () => {
      live = false;
    };
  }, [form.repo]);

  useEffect(() => {
    if (!form.repo || existing) return;
    factorySuggest(form.repo)
      .then((s) => setForm((f) => (f.repo === form.repo ? { ...f, checks: s.checks, prepare: s.prepare, base: s.base } : f)))
      .catch((e: unknown) => reportError("Couldn't read the repo for its checks", e));
  }, [existing, form.repo]);

  useEffect(() => {
    let live = true;
    const load =
      form.provider === "codex"
        ? codexModels().then((m) => m.map((x) => ({ id: x.id, name: x.name })))
        : claudeModels().then((m) => m.filter((x) => !x.older).map((x) => ({ id: x.id, name: x.name })));
    load.then((m) => live && setModels(m)).catch((e: unknown) => reportError("Couldn't list the models", e));
    return () => {
      live = false;
    };
  }, [form.provider]);

  const pickRepo = async (path: string) => {
    if (path !== CHOOSE) {
      const r = repos.find((x) => x.settings.path === path);
      setForm(r ? formOf(r) : { ...blankForm(path, form.provider), tracker: form.tracker });
      return;
    }
    try {
      const folder = await openDialog({ directory: true, title: "Which repo gets a factory?" });
      if (typeof folder === "string") setForm({ ...blankForm(folder, form.provider), tracker: form.tracker });
    } catch (e) {
      reportError("Couldn't open the folder picker", e);
    }
  };

  const save = async () => {
    const wrong = line && lineProblem(line);
    if (wrong) {
      setSection("stations");
      setProblem(wrong);
      return;
    }
    setSaving(true);
    setProblem(undefined);
    try {
      await factorySetup({
        repo: form.repo,
        tracker: form.tracker,
        project: form.project.trim() || null,
        workspace: form.workspace.trim() || null,
        planeUrl: form.planeUrl.trim() || null,
        checks: form.checks.filter((c) => c.trim()),
        prepare: form.prepare.filter((c) => c.trim()),
        base: form.base,
        concurrency: form.concurrency,
        pauseAll: form.pauseAll,
        protectedPaths: form.protectedPaths,
        prFooter: form.prFooter.trim() || null,
        roundCap: form.roundCap,
        checkTimeoutS: form.checkTimeoutS,
        branch: form.branch.trim() || DEFAULT_BRANCH,
        provider: form.provider,
        model: form.model || null,
        effort: existing?.settings.effort ?? null,
        allow: existing?.settings.allow ?? [],
      });
      // Only an edited line is written, so a repo nobody customised keeps no pipeline file.
      if (line && lineView && !sameLine(line, lineView.line)) await factoryLineSave(form.repo, line);
      onSaved(form.repo, daily || null);
    } catch (e) {
      setProblem(errorText(e));
      setSaving(false);
    }
  };

  const repoOptions = [...new Set([...repos.map((r) => r.settings.path), ...folders, ...(form.repo ? [form.repo] : [])])].map((p) => ({ value: p, name: folderName(p), desc: p }));
  const here = SECTIONS.find((s) => s.id === section) ?? SECTIONS[0];
  const needsRepo = !form.repo && section !== "repo";
  return (
    <Modal label="Factory setup" width={980} onClose={onClose}>
      <div className="set">
        <nav className="set-nav" aria-label="Factory setup sections">
          <h2 className="disp it set-title fx-setup-title">Factory setup</h2>
          <span className="small dim fx-setup-repo ellipsis">{form.repo ? folderName(form.repo) : "A new factory"}</span>
          {SECTIONS.map((s) => (
            <button key={s.id} type="button" aria-current={section === s.id ? "page" : undefined} className={`set-tab${section === s.id ? " on" : ""}`} onClick={() => setSection(s.id)}>
              <Stroke d={s.icon} size={16} width={1.8} />
              {s.label}
            </button>
          ))}
        </nav>
        <div className="fx-setup-main">
          <div className="set-body scrolly">
            <div className="row gap12 set-head">
              <span className="col gap2 grow">
                <h3 className="disp it set-h">{here.label}</h3>
                <span className="small dim">{here.blurb}</span>
              </span>
              <button type="button" className="close" aria-label="Close factory setup" onClick={onClose}>
                ×
              </button>
            </div>
            {needsRepo ? (
              <div className="set-row">
                <span className="grow small dim">Pick the repo first: everything here is for one repo.</span>
                <button type="button" className="btn-light" onClick={() => setSection("repo")}>
                  Pick a repo
                </button>
              </div>
            ) : (
              <>
                {section === "repo" && <RepoSection form={form} set={set} repoOptions={repoOptions} models={models} onRepo={(p) => void pickRepo(p)} />}
                {section === "tickets" && <TicketsSection form={form} set={set} />}
                {section === "checks" && <ChecksSection form={form} set={set} />}
                {section === "stations" &&
                  (lineView && line ? (
                    <LineEditor view={lineView} line={line} onChange={setLine} />
                  ) : (
                    <Skeleton rows={5} icon label="Reading who works each station" widths={["35%", "45%", "40%", "50%", "30%"]} />
                  ))}
                {section === "limits" && <LimitsSection form={form} set={set} daily={daily} onDaily={setDaily} />}
                {section === "prs" && <PullsSection form={form} set={set} />}
              </>
            )}
          </div>
          <footer className="fx-setup-foot">
            {problem ? <ErrorNote className="grow small" text={problem} /> : <span className="grow" />}
            <button type="button" className="btn-line" onClick={onClose}>
              Cancel
            </button>
            <button type="button" className="btn-hot" disabled={!form.repo || saving} onClick={() => void save()}>
              {saving ? "Saving…" : existing ? "Save changes" : "Open the factory"}
            </button>
          </footer>
        </div>
      </div>
    </Modal>
  );
}
