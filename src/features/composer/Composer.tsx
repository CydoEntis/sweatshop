import { useEffect, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { folderName } from "../../shared/format";
import { showCombo } from "../../shared/keys";
import { NO_MODS, type AgentSkill, type BranchPlan, type Keys, type Machine, type Mods, type PermissionMode, type Project, type Provider, type RageLevel, type Reply, type SandboxMode } from "../../shared/types";
import { SkeletonBlock } from "../../shared/ui/Skeleton";
import { ZoomImage } from "../../shared/ui/ZoomImage";
import { AskCard } from "../chat/AskCard";
import type { Ask } from "../chat/ask";
import { ContextMeter, ContextPopover } from "../context/ContextMeter";
import { meterFor, parseCompact } from "../context/context";
import { Dock } from "../crew/Dock";
import { ModelPicker } from "../models/ModelPicker";
import { MicButton, useVoice, VoiceStatus } from "../voice/Voice";
import { FloorButton, ImageButton, ModelChip, ModePicker, ModTokens, RageOn, SendButtons } from "./BoxFoot";
import { BoxNote } from "./BoxNote";
import { BtwCard, type Btw } from "./BtwCard";
import type { CrewChoice } from "./CrewMenu";
import { useClickAway } from "../../shared/ui/useClickAway";
import { useCapsLock, useShortcut } from "./hooks";
import { modOff, modTokens, toggleMod, withModOn } from "./mods";
import { needsLook } from "../crew/crew";
import { runningReply } from "../projects/floor";
import { liveStatus } from "./live";
import { insertWords, optCmd, placeholderFor, planSubmit, sendPress, skillOptions, withLine, type AgentCall, type Opt } from "./order";
import { Pickers } from "./Pickers";
import { QueueStack, type QueueActions } from "./QueueStack";
import type { Command, SkillId } from "./skills";
import { SkillsMenu } from "./SkillsMenu";
import { Tips } from "./Tips";
import { useDraft, useInsert, type Insert } from "./useDraft";
import { useFileDrop, useImages, type Image } from "./useImages";
import { useRageKeys } from "./useRageKeys";

export type { Btw } from "./BtwCard";
export type { QueueActions } from "./QueueStack";

/** `skill` is the agent's own skill the order calls, with `args` the words after its name. */
export type Outgoing = {
  words: string;
  keys: number[];
  mods: Mods;
  images: string[];
  skill?: AgentSkill;
  args?: string;
  /** Some of the order was spoken into the mic, and whether it was yelled. */
  voice?: { shouted: boolean };
};

type MenuId = "folder" | "branch" | "sandbox" | "model" | "crew" | "context";
type Spot = { x: number; y: number };

/** The box while Caps Lock is on: red hot, whatever the gauge says. */
const CAPS_BORDER = "#FF2A1F";
const CAPS_GLOW = "0 0 0 2px #FF2A1F30, 0 -6px 22px #FF2A1F33, inset 0 -20px 34px -28px #FF2A1F66";
const BORDER = ["#463D33", "#FF9F1CB3", "#FF5A1F", "#FF1F3D"] as const;
// A calm box has no glow; heat adds a tight one, so the box reads hot without a halo over the chat.
const GLOW = ["none", "0 -4px 16px #FF9F1C1F", "0 0 0 2px #FF5A1F1A, 0 -6px 20px #FF5A1F2E", "0 0 0 2px #FF1F3D26, 0 -8px 26px #FF1F3D40"] as const;

const boxStyle = (level: RageLevel, raging: boolean) => ({
  borderColor: raging ? CAPS_BORDER : BORDER[level],
  boxShadow: raging ? (level === 0 ? CAPS_GLOW : `${GLOW[level]}, ${CAPS_GLOW}`) : GLOW[level],
});

function topMiddle(el: HTMLElement | null): Spot {
  const box = el?.getBoundingClientRect();
  return box ? { x: box.left + box.width / 2, y: box.top } : { x: 0, y: 0 };
}

type ComposerProps = {
  project: Project;
  level: RageLevel;
  accent: string;
  busy: boolean;
  stopping: boolean;
  shift?: Reply;
  now: number;
  reporting: boolean;
  burnHistory: number[];
  floorOpen: boolean;
  note?: string;
  boxClass: string;
  boxRef: RefObject<HTMLDivElement | null>;
  recent: string[];
  onToggleFloor: () => void;
  /** `now` sends past the queue, stopping the foreman if it is busy. */
  onSend: (out: Outgoing, now?: boolean) => Promise<boolean>;
  onSkill: (id: SkillId) => void;
  onMod: (id: SkillId, on: boolean) => void;
  onStop: () => void;
  /** Shortens the chat: the agent compacts its session, or a fresh one starts with a recap. */
  onCompact: (focus: string) => void;
  onFresh: () => void;
  /** Ends the session with no recap. */
  onClear: () => void;
  onAngryKey: (points: number, at: Spot) => void;
  onTyped: () => void;
  onOpenHelper: (id: string) => void;
  onSlipFinished: () => void;
  onFire?: (helperId: string) => void;
  onPatch: (patch: Partial<Project>) => void;
  onFolder: (path: string, machine?: Machine) => void;
  onBrowse: () => void;
  /** What is being cloned for this project, while it is. */
  cloning?: string;
  cloneInto: string;
  onClone: (source: string, machine?: Machine, into?: string) => void;
  onCloneInto: () => void;
  machines: Machine[];
  onAddMachine: () => void;
  /** Copies dropped files into the project; resolves to a line for the foreman, or nothing. */
  onDropFiles: (paths: string[]) => Promise<string | undefined>;
  onNoProject: () => void;
  /** Picks a model, switching the foreman to another agent when it is another agent's. */
  onAgent: (provider: Provider, model: string) => void;
  onBranch: (plan: BranchPlan) => void;
  onSandbox: (mode: SandboxMode) => void;
  /** Who runs the project: a chip on a new project, a note under the box after. */
  crew?: CrewChoice;
  onToast: (text: string) => void;
  /** The agent's own skills and commands in this folder, or why they couldn't be listed. */
  agentSkills: { skills: AgentSkill[]; error?: string; loading?: boolean };
  btw?: Btw;
  onBtw: (question: string) => void;
  onCloseBtw: () => void;
  /** The foreman's question waiting on the boss, shown as a picker over the box. */
  ask?: { id: string; ask: Ask; who: string; onAnswer: (text: string) => void; onDismiss: () => void } | false;
  /** Words from the chat for the box: a quote goes on the end, an order to edit takes the box's place. */
  insert?: Insert;
  /** Orders waiting for the foreman to finish, oldest first. */
  queued: string[];
  onQueue: QueueActions;
  sendKey: Keys["send"];
  shutUpKey: string;
  /** The permission mode from Settings, used until the chat picks its own. */
  defaultMode: PermissionMode;
  /** Voice orders, when they're on: the shortcut and whether a yell comes out in capitals. */
  voice?: { key: string; shoutCaps: boolean };
  /** Heat from yelling into the mic, sparking from the mic button. */
  onShout: (points: number, at: Spot) => void;
};

/** The composer's menus mark themselves with `data-menu`, so a press on any of them keeps it open. */
const inMenu = (target: Element) => target.closest("[data-menu]") !== null;

export function Composer(props: ComposerProps) {
  const { project, level, busy, shift } = props;
  const live = liveStatus(project, runningReply(project));
  const area = useRef<HTMLTextAreaElement>(null);
  const micRef = useRef<HTMLSpanElement>(null);
  const { draft, setDraft, keep: keepDraft, forget: forgetDraft } = useDraft(project, props.onPatch);
  const [mods, setMods] = useState<Mods>(NO_MODS);
  const [highlight, setHighlight] = useState(0);
  /** One menu open at a time: the folder and branch pickers, or the agent and model menu. */
  const [menu, setMenu] = useState<MenuId>();
  // Caps Lock is the rage switch: typed normally, an order is just an order.
  const [caps, setCaps] = useCapsLock();
  const [focused, setFocused] = useState(false);
  const raging = caps && focused;
  const images = useImages(props.onToast);
  const dragging = useFileDrop(images.attach, (paths) => void props.onDropFiles(paths).then((line) => line && setDraft((d) => withLine(d, line))));
  const rage = useRageKeys(area, { typed: props.onTyped, angry: props.onAngryKey });
  /** The next send jumps the queue: set by Ctrl+Shift+Enter, read once by send. */
  const sendNow = useRef(false);
  const spoke = useRef<{ shouted: boolean } | undefined>(undefined);
  /** The box as it was when the mic started, and where the spoken words go in it. */
  const heard = useRef<{ draft: string; at: number } | undefined>(undefined);
  const draftNow = useRef(draft);
  draftNow.current = draft;
  const voice = useVoice({
    shoutCaps: props.voice?.shoutCaps ?? false,
    onToast: props.onToast,
    onShout: (points) => props.onShout(points, topMiddle(micRef.current)),
    // The words show up in the box as they're heard; each new reading replaces the last one's.
    onWords: (text, final, shouted) => {
      const el = area.current;
      const d = draftNow.current;
      heard.current ??= { draft: d, at: el && document.activeElement === el ? el.selectionStart : d.length };
      const base = heard.current;
      const next = text ? insertWords(base.draft, base.at, text) : base.draft;
      setDraft(next);
      if (!final) return;
      heard.current = undefined;
      if (text) spoke.current = { shouted: shouted || Boolean(spoke.current?.shouted) };
      el?.focus();
      const caret = text ? next.length - (base.draft.length - base.at) : base.at;
      requestAnimationFrame(() => el?.setSelectionRange(caret, caret));
    },
  });
  const hearing = voice.state.step === "listening" || voice.state.step === "writing";
  useShortcut(props.voice?.key, voice.toggle);
  useInsert(props.insert, setDraft, area);
  useClickAway(menu !== undefined, inMenu, () => setMenu(undefined));
  useEffect(() => {
    area.current?.focus();
  }, [project.id]);

  const options = skillOptions(draft, props.agentSkills.skills);
  const listing = draft === "/" && (props.agentSkills.error || props.agentSkills.loading) ? props.agentSkills : undefined;
  const sendLabel = props.sendKey === "modEnter" ? showCombo("Mod+Enter") : "Enter";
  // A bot's chat has no folder or branch to pick, so it opens as a chat, not as the new-project box.
  const fresh = project.fresh && !project.bot;
  // A fired foreman's finished crew stays on the Floor, not over the new foreman's message box.
  const ownShift = shift && (!shift.done || shift.who === project.foreman?.badge) ? shift : undefined;
  // The bar is for helpers still at it, and for any that stopped or failed until the boss deals with
  // them; once every helper has finished cleanly they stay under that reply as "N helpers" and the bar goes.
  const showDock = !fresh && Boolean(ownShift && (!ownShift.done || ownShift.crew.some((h) => h.status === "working" || needsLook(h))) && ownShift.crew.some((h) => h.status !== "slipped"));
  const hasWords = Boolean(draft.trim());
  const meter = fresh ? undefined : meterFor(project);
  const toggleMenu = (id: MenuId) => setMenu(menu === id ? undefined : id);

  async function send(words: string, withMods: Mods, agent?: AgentCall) {
    const now = sendNow.current;
    sendNow.current = false;
    const out = { words, keys: rage.keys.current, mods: withMods, images: images.images.map((i) => i.path), skill: agent?.skill, args: agent?.args, voice: spoke.current };
    if (!(await props.onSend(out, now))) return;
    spoke.current = undefined;
    forgetDraft();
    setMods(NO_MODS);
    images.clear();
    rage.reset();
  }

  const clearBox = () => {
    setDraft("");
    setHighlight(0);
  };

  function switchMod(id: SkillId, count?: number) {
    const next = toggleMod(mods, id, count);
    if (!next) return;
    setMods(next.mods);
    props.onMod(id, next.on);
  }

  function runSkill({ skill, count, rest }: Command) {
    clearBox();
    if (skill.id === "clear") return props.onClear();
    if (!skill.mod) return props.onSkill(skill.id);
    switchMod(skill.id, count);
    if (rest) void send(rest, withModOn(mods, skill.id, count));
  }

  function submit(chosen?: Opt) {
    const text = draft.trim();
    if (!text) return;
    const compact = parseCompact(text);
    if (compact) {
      clearBox();
      return props.onCompact(compact.focus);
    }
    const plan = planSubmit(text, chosen ?? options[highlight], props.agentSkills.skills);
    switch (plan.kind) {
      case "send":
        return void send(plan.words, mods, plan.agent);
      case "toast":
        return props.onToast(plan.text);
      case "compact":
        clearBox();
        return props.onCompact(plan.focus);
      case "btw":
        clearBox();
        return props.onBtw(plan.question);
      case "skill":
        return runSkill(plan);
    }
  }

  /** Arrows move through the skills menu and Tab completes the highlighted one. */
  function moveInMenu(e: KeyboardEvent<HTMLTextAreaElement>): boolean {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const step = e.key === "ArrowDown" ? 1 : -1;
      setHighlight((highlight + step + options.length) % options.length);
      return true;
    }
    if (e.key !== "Tab") return false;
    e.preventDefault();
    const opt = options[highlight];
    if (opt) setDraft(`${optCmd(opt)} `);
    return true;
  }

  /** Escape closes an open menu first, then drops a half-typed command. */
  function escape(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (menu) {
      e.stopPropagation();
      return setMenu(undefined);
    }
    if (draft.startsWith("/")) {
      e.stopPropagation();
      setDraft("");
    }
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (options.length && moveInMenu(e)) return;
    if (e.key === "Escape") return escape(e);
    const press = sendPress(e, props.sendKey);
    if (press) {
      e.preventDefault();
      if (press === "now") sendNow.current = true;
      return submit();
    }
    if (e.key.length !== 1 || e.ctrlKey || e.metaKey || e.altKey) return;
    rage.onChar(e, draft);
  }

  return (
    <div className={`composer-zone${fresh ? " centred" : ""}`}>
      <div className="composer-inner">
        {fresh && <FreshTitle />}
        {props.btw && <BtwCard btw={props.btw} onClose={props.onCloseBtw} onToast={props.onToast} />}
        {props.ask && !busy && <AskCard key={props.ask.id} ask={props.ask.ask} who={props.ask.who} onAnswer={props.ask.onAnswer} onDismiss={props.ask.onDismiss} />}
        {props.queued.length > 0 && <QueueStack queued={props.queued} actions={props.onQueue} sendNowKey={showCombo("Mod+Shift+Enter")} />}
        {!fresh && <Tips project={project} busy={busy} focused={focused} crewHired={Boolean(showDock && shift?.crew.length)} shutUpKey={props.shutUpKey} voice={Boolean(props.voice)} />}
        <div ref={props.boxRef} className={`box ${props.boxClass}${dragging ? " dropping" : ""}`} style={boxStyle(level, raging)}>
          {dragging && <DropHint project={project} />}
          {(options.length > 0 || listing) && <SkillsMenu options={options} highlight={highlight} provider={project.provider} listing={listing} onPick={submit} />}
          {menu === "model" && (
            <ModelPicker
              project={project}
              busy={busy}
              onPick={props.onAgent}
              onEffort={(effort) => props.onPatch({ effort })}
              onClose={() => {
                setMenu(undefined);
                area.current?.focus();
              }}
            />
          )}
          {meter && menu === "context" && (
            <ContextPopover meter={meter} inPlace={project.provider === "claude" && Boolean(project.foreman?.sessionId) && !project.team} busy={busy} onCompact={props.onCompact} onFresh={props.onFresh} onClear={props.onClear} onClose={() => setMenu(undefined)} />
          )}
          {showDock && ownShift && project.foreman && (
            <Dock
              shift={ownShift}
              folder={project.folder}
              rage={props.accent}
              now={props.now}
              depts={project.depts}
              reporting={props.reporting}
              warned={project.warned}
              burnHistory={props.burnHistory}
              onOpen={props.onOpenHelper}
              onPickUp={(text) => {
                setDraft((d) => withLine(d, text));
                area.current?.focus();
              }}
              onSlipFinished={props.onSlipFinished}
              onFire={props.onFire}
            />
          )}
          {fresh && (
            <Pickers
              project={project}
              recent={props.recent}
              open={menu === "model" || menu === "context" ? undefined : menu}
              onOpen={setMenu}
              onFolder={props.onFolder}
              onBrowse={props.onBrowse}
              cloning={props.cloning}
              cloneInto={props.cloneInto}
              onClone={props.onClone}
              onCloneInto={props.onCloneInto}
              machines={props.machines}
              onAddMachine={props.onAddMachine}
              onNoProject={props.onNoProject}
              onBranch={props.onBranch}
              onSandbox={props.onSandbox}
              crew={props.crew}
            />
          )}
          {images.images.length > 0 && <Thumbs images={images.images} onRemove={images.remove} />}
          <label htmlFor="order" className="sr-only">
            Order for the foreman
          </label>
          <textarea
            id="order"
            ref={area}
            value={draft}
            rows={2}
            placeholder={hearing ? "Listening… your words show up here as you talk." : placeholderFor(project, fresh, busy ? live : undefined)}
            disabled={!project.foreman}
            // While the mic writes into the box, typing would fight it for the same words.
            readOnly={hearing}
            className={hearing ? "hearing" : undefined}
            onChange={(e) => {
              setDraft(e.target.value);
              setHighlight(0);
            }}
            onKeyDown={onKeyDown}
            onMouseDown={(e) => setCaps(e.getModifierState("CapsLock"))}
            onPaste={images.onPaste}
            onFocus={() => setFocused(true)}
            onBlur={() => {
              setFocused(false);
              keepDraft();
            }}
          />
          <div className="box-foot">
            <ImageButton onClick={() => void images.pick()} />
            <ModelChip project={project} open={menu === "model"} onToggle={() => toggleMenu("model")} />
            <ModePicker mode={project.permissionMode ?? props.defaultMode} onPick={(permissionMode) => props.onPatch({ permissionMode })} />
            <ModTokens tokens={modTokens(mods)} onRemove={(id) => setMods({ ...mods, ...modOff(id) })} />
            <span className="grow" />
            {meter && <ContextMeter meter={meter} open={menu === "context"} onToggle={() => toggleMenu("context")} />}
            <VoiceStatus state={voice.state} now={props.now} levels={voice.levels} />
            {raging && voice.state.step === "idle" && <RageOn />}
            {props.voice && (
              <span ref={micRef} className="mic-wrap">
                <MicButton voice={voice} keyLabel={showCombo(props.voice.key)} />
              </span>
            )}
            {!fresh && <FloorButton open={props.floorOpen} onToggle={props.onToggleFloor} />}
            <SendButtons
              level={level}
              busy={busy}
              stopping={props.stopping}
              hasWords={hasWords}
              canSend={hasWords && Boolean(project.foreman)}
              live={live}
              sendKey={sendLabel}
              shutUpKey={props.shutUpKey}
              onSubmit={() => submit()}
              onStop={props.onStop}
            />
          </div>
        </div>
        {!fresh && <BoxNote project={project} note={props.note} swarm={mods.swarm} crew={props.crew} crewOpen={menu === "crew"} onCrewOpen={(open) => setMenu(open ? "crew" : undefined)} />}
        {fresh && props.note && <div className="box-note centre toast">{props.note}</div>}
      </div>
    </div>
  );
}

function FreshTitle() {
  return (
    <div className="fresh-title msgin">
      <div className="disp it">What are we breaking today?</div>
      <div className="dim">Pick a project and branch above the box, or choose No project and just chat.</div>
    </div>
  );
}

function DropHint({ project }: { project: Project }) {
  const where = project.root ? (project.machine ? `the folder on ${project.machine.name}` : "the project folder") : "the project once you pick one";
  return (
    <div className="drop-hint" aria-hidden>
      <strong>Drop it.</strong> Pictures go with your order; other files are copied into {where}.
    </div>
  );
}

function Thumbs({ images, onRemove }: { images: Image[]; onRemove: (path: string) => void }) {
  return (
    <div className="thumbs">
      {images.map((img) => (
        <span key={img.path} className="thumb" title={folderName(img.path)}>
          {img.url ? <ZoomImage src={img.url} alt={folderName(img.path)} /> : <SkeletonBlock label="Loading the picture" />}
          <button type="button" aria-label="Remove picture" onClick={() => onRemove(img.path)}>
            ×
          </button>
        </span>
      ))}
    </div>
  );
}
