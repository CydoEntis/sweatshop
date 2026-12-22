import { useEffect, useRef, useState } from "react";
import { errorText, factoryLine, factoryLineSave, factorySetup, type Line, type LineView, type RepoView } from "../../shared/api";
import { ErrorNote } from "../../shared/ui/ErrorNote";
import { ICON, Stroke } from "../../shared/ui/Icons";
import { Skeleton } from "../../shared/ui/Skeleton";
import { AgentSection, CheckTimeRow, LimitsSection, PullsSection } from "./EditorSections";
import { LineEditor } from "./LineEditor";
import { PALETTE, PhaseColorsSection } from "./PhaseColorsSection";
import type { PhaseColors } from "./phaseColors";
import { lineProblem, sameLine, type TileKey } from "./lineEdit";
import { formOf, toSetup, type Form } from "./setupForm";
import { CommandsStep, TicketsStep } from "./SetupSteps";
import { useTicketReach } from "./ticketReach";

const SECTIONS = [
  { id: "line", label: "The line", icon: ICON.factory, sub: "Five stations, in order. Click one to change who works it." },
  { id: "agent", label: "Agent", icon: ICON.bot, sub: "The agent that works every station." },
  { id: "limits", label: "Limits", icon: ICON.shield, sub: "How much it does at once, and when it asks you." },
  { id: "checks", label: "Commands & checks", icon: ICON.tick, sub: "What runs before each job, and what proves a change works." },
  { id: "tickets", label: "Tickets", icon: ICON.ticket, sub: "Where this factory's tickets come from. Sweatshop only reads them." },
  { id: "phases", label: "Phase colours", icon: PALETTE, sub: "The colour of each phase on the floor. Default follows your theme." },
  { id: "prs", label: "Pull requests", icon: ICON.pull, sub: "What finished work looks like." },
] as const;
type Section = (typeof SECTIONS)[number]["id"];
/** Edits wait this long for the next keystroke before they're saved. */
const SAVE_AFTER_MS = 700;

type Saving = { state: "idle" | "saving" | "saved" } | { state: "failed"; problem: string };

/**
 * One factory's settings, one section at a time. Every change saves itself shortly after it's
 * made, so there's no Save button to forget. `station` opens The line on that station, for the
 * floor's Edit buttons.
 */
export function FactorySettings({ repo, station, budget, onBudget, phaseColors, onPhaseColors, onBack }: { repo: RepoView; station?: TileKey; budget: number | null; onBudget: (tokens: number | null) => void; phaseColors: PhaseColors; onPhaseColors: (next: PhaseColors) => void; onBack: () => void }) {
  const [form, setForm] = useState<Form>(() => formOf(repo));
  const [section, setSection] = useState<Section>("line");
  const [view, setView] = useState<LineView>();
  const [line, setLine] = useState<Line>();
  const [saving, setSaving] = useState<Saving>({ state: "idle" });
  const edited = useRef(false);
  const savedLine = useRef<Line | undefined>(undefined);
  // The floor re-reads the repo every few seconds; only an edit, not a fresh read, should save.
  const kept = useRef(repo);
  kept.current = repo;
  const reach = useTicketReach(form);
  const set = (patch: Partial<Form>) => {
    edited.current = true;
    setForm((f) => ({ ...f, ...patch }));
  };
  const editLine = (next: Line) => {
    edited.current = true;
    setLine(next);
  };

  useEffect(() => {
    let live = true;
    factoryLine(repo.settings.path)
      .then((v) => {
        if (!live) return;
        setView(v);
        setLine(v.line);
        savedLine.current = v.line;
      })
      .catch((e: unknown) => live && setSaving({ state: "failed", problem: errorText(e) }));
    return () => {
      live = false;
    };
  }, [repo.settings.path]);

  useEffect(() => {
    if (!edited.current) return;
    const timer = setTimeout(() => {
      const wrong = line && lineProblem(line);
      setSaving({ state: "saving" });
      const saveLine = async () => {
        if (!line || wrong || sameLine(line, savedLine.current)) return;
        await factoryLineSave(form.repo, line);
        savedLine.current = line;
      };
      factorySetup(toSetup(form, kept.current))
        .then(saveLine)
        .then(
          () => setSaving(wrong ? { state: "failed", problem: `The line isn't saved: ${wrong}` } : { state: "saved" }),
          (e: unknown) => setSaving({ state: "failed", problem: errorText(e) }),
        );
    }, SAVE_AFTER_MS);
    return () => clearTimeout(timer);
  }, [form, line]);

  const here = SECTIONS.find((s) => s.id === section) ?? SECTIONS[0];
  return (
    <div className="fxs">
      <header className="fxs-top">
        <button type="button" className="pg-btn" onClick={onBack}>
          <Stroke d={ICON.left} size={13} width={2.4} />
          Floor
        </button>
        <h1 className="disp it">Factory settings</h1>
        <span className="fxs-repo mono">{repo.name}</span>
        <span className="grow" />
        <span className={`small fxs-saved ${saving.state}`} role="status">
          {saving.state === "saving" ? "Saving…" : saving.state === "saved" ? "Saved" : "Changes save as you go"}
        </span>
      </header>
      <div className="fxs-body">
        <nav className="fxs-nav" aria-label="Factory settings sections">
          {SECTIONS.map((s) => (
            <button key={s.id} type="button" aria-current={section === s.id ? "page" : undefined} className={`set-tab${section === s.id ? " on" : ""}`} onClick={() => setSection(s.id)}>
              <Stroke d={s.icon} size={15} width={1.9} />
              {s.label}
            </button>
          ))}
        </nav>
        <div className="fxs-main scrolly">
          <div className="fxs-page">
            <h2 className="disp it fxs-h">{here.label}</h2>
            <p className="small dim fxs-sub">{here.sub}</p>
            {saving.state === "failed" && <ErrorNote className="small" lead="Not saved" text={saving.problem} />}
            {section === "line" && (view && line ? <LineEditor view={view} line={line} start={station} onChange={editLine} /> : <Skeleton rows={4} icon label="Reading who works each station" widths={["40%", "55%", "35%", "50%"]} />)}
            {section === "agent" && <AgentSection form={form} set={set} />}
            {section === "limits" && <LimitsSection form={form} set={set} daily={budget ?? 0} onDaily={(n) => onBudget(n || null)} />}
            {section === "checks" && (
              <>
                <CommandsStep form={form} set={set} />
                <CheckTimeRow form={form} set={set} />
              </>
            )}
            {section === "tickets" && <TicketsStep form={form} set={set} reach={reach.reach} onCheck={reach.check} />}
            {section === "phases" && <PhaseColorsSection colors={phaseColors} onChange={onPhaseColors} />}
            {section === "prs" && <PullsSection form={form} set={set} />}
          </div>
        </div>
      </div>
    </div>
  );
}
