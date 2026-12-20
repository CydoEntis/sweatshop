import { AskCard } from "../chat/AskCard";
import type { Ask } from "../chat/ask";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { Fragment, useEffect, useRef, useState, type ClipboardEvent, type KeyboardEvent, type RefObject } from "react";
import { errorText, imagePreview, savePaste } from "../../shared/api";
import { folderName, homePath } from "../../shared/format";
import { matches, showCombo } from "../../shared/keys";
import { keyAnger } from "../rage/heat";
import { LEVELS, MAX_SWARM, MIN_SWARM } from "../rage/rage";
import { parseAgentCommand, parseCommand, suggest, suggestAgent, type Skill, type SkillId } from "./skills";
import { NO_MODS, type AgentSkill, type BranchPlan, type Keys, type Machine, type Mods, type Project, type Provider, type RageLevel, type Reply } from "../../shared/types";
import { Dock } from "../crew/Dock";
import { Hint } from "../onboarding/Hint";
import { Markdown } from "../chat/Markdown";
import { AgentLogo, AngryFlame, FolderMark, ICON, PROVIDERS, Stroke } from "../../shared/ui/Icons";
import { modelLabel } from "../models/models";
import { ModelPicker } from "../models/ModelPicker";
import { CrewMenu, Pickers, type CrewChoice } from "./Pickers";
import { MicButton, useVoice, VoiceStatus } from "../voice/Voice";
import { Skeleton, SkeletonBlock } from "../../shared/ui/Skeleton";

const KEY_WINDOW_MS = 3000;
const MAX_KEYS_KEPT = 12;
const DEFAULT_SWARM = 8;
const MAX_IMAGES = 6;
/** Pictures go with the order itself; any other dropped file is copied into the project. */
const PICTURE = /\.(png|jpe?g|gif|webp)$/i;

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

/** A side question (/btw) and its answer, shown over the box; it never joins the chat. */
export type Btw = { id: string; question: string; answer: string; done: boolean; error?: string };

type Opt = { kind: "sweat"; skill: Skill } | { kind: "agent"; skill: AgentSkill };
const optCmd = (o: Opt) => (o.kind === "sweat" ? o.skill.cmd : `/${o.skill.name}`);
/** The agent's skills shown at once; typing narrows the rest down. */
const AGENT_SHOWN = 40;

type Image = { path: string; url?: string };
type MenuId = "folder" | "branch" | "model" | "crew";

let measurer: CanvasRenderingContext2D | null | undefined;
function textWidth(text: string): number {
  measurer ??= document.createElement("canvas").getContext("2d");
  if (!measurer) return text.length * 8;
  measurer.font = '15px "Inter Variable", Inter, sans-serif';
  return measurer.measureText(text).width;
}

export function Composer(props: {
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
  onAngryKey: (points: number, at: { x: number; y: number }) => void;
  onTyped: () => void;
  onOpenHelper: (id: string) => void;
  onSlipFinished: () => void;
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
  insert?: { n: number; text: string; mode: "quote" | "edit" };
  /** Orders waiting for the foreman to finish, oldest first. */
  queued: string[];
  onQueue: QueueActions;
  sendKey: Keys["send"];
  shutUpKey: string;
  /** Voice orders, when they're on: the shortcut and whether a yell comes out in capitals. */
  voice?: { key: string; shoutCaps: boolean };
  /** Heat from yelling into the mic, sparking from the mic button. */
  onShout: (points: number, at: { x: number; y: number }) => void;
}) {
  const { project, level, accent, busy, shift } = props;
  const [draft, setDraft] = useState(project.draft ?? "");
  const [mods, setMods] = useState<Mods>(NO_MODS);
  const [images, setImages] = useState<Image[]>([]);
  const [highlight, setHighlight] = useState(0);
  /** One menu open at a time: the folder and branch pickers, or the agent and model menu. */
  const [menu, setMenu] = useState<MenuId>();
  const [dragging, setDragging] = useState(false);
  const keys = useRef<number[]>([]);
  const lastKey = useRef(0);
  // Caps Lock is the rage switch: typed normally, an order is just an order.
  const [caps, setCaps] = useState(false);
  const [focused, setFocused] = useState(false);
  const raging = caps && focused;
  const area = useRef<HTMLTextAreaElement>(null);
  const micRef = useRef<HTMLSpanElement>(null);
  const spoke = useRef<{ shouted: boolean } | undefined>(undefined);
  const voice = useVoice({
    shoutCaps: props.voice?.shoutCaps ?? false,
    onToast: props.onToast,
    onShout: (points) => {
      const box = micRef.current?.getBoundingClientRect();
      props.onShout(points, box ? { x: box.left + box.width / 2, y: box.top } : { x: 0, y: 0 });
    },
    onText: (text, shouted) => {
      spoke.current = { shouted: shouted || Boolean(spoke.current?.shouted) };
      const el = area.current;
      setDraft((d) => {
        const at = el && document.activeElement === el ? el.selectionStart : d.length;
        const before = d.slice(0, at);
        const after = d.slice(at);
        const gap = before && !/\s$/.test(before) ? " " : "";
        return `${before}${gap}${text}${after && !/^\s/.test(after) ? " " : ""}${after}`;
      });
      el?.focus();
    },
  });
  const voiceKey = props.voice?.key;
  const toggleVoice = voice.toggle;
  useEffect(() => {
    if (!voiceKey) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.repeat || !matches(e, voiceKey)) return;
      e.preventDefault();
      toggleVoice();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [voiceKey, toggleVoice]);

  const sweat = suggest(draft);
  const agentLabel = PROVIDERS[project.provider].label;
  const agentOpts = suggestAgent(draft, props.agentSkills.skills).filter((a) => !sweat.some((s) => s.cmd === `/${a.name}`));
  const list: Opt[] = [...sweat.map((skill) => ({ kind: "sweat" as const, skill })), ...agentOpts.slice(0, AGENT_SHOWN).map((skill) => ({ kind: "agent" as const, skill }))];
  const menuOpen = list.length > 0 || (draft === "/" && Boolean(props.agentSkills.error || props.agentSkills.loading));
  const sendLabel = props.sendKey === "modEnter" ? showCombo("Mod+Enter") : "Enter";
  // A bot's chat has no folder or branch to pick, so it opens as a chat, not as the new-project box.
  const fresh = project.fresh && !project.bot;
  // A fired foreman's finished crew stays on the Floor, not over the new foreman's message box.
  const ownShift = shift && (!shift.done || shift.who === project.foreman?.badge);
  const showDock = !fresh && ownShift && shift.crew.some((h) => h.status !== "slipped");

  useEffect(() => {
    area.current?.focus();
  }, [project.id]);

  // Unsent words stay with the project: kept when the box loses focus and when the boss switches away.
  const saved = useRef(project.draft ?? "");
  const latestDraft = useRef(draft);
  latestDraft.current = draft;
  const onPatch = useRef(props.onPatch);
  onPatch.current = props.onPatch;
  const keepDraft = () => {
    if (latestDraft.current === saved.current) return;
    saved.current = latestDraft.current;
    onPatch.current({ draft: latestDraft.current || undefined });
  };
  useEffect(() => keepDraft, []);

  useEffect(() => {
    if (!menu) return;
    const shut = (e: PointerEvent) => {
      if (!(e.target instanceof Element) || !e.target.closest("[data-menu]")) setMenu(undefined);
    };
    window.addEventListener("pointerdown", shut);
    return () => window.removeEventListener("pointerdown", shut);
  }, [menu]);

  const setModsAnd = (next: Mods, id: SkillId, on: boolean) => {
    setMods(next);
    props.onMod(id, on);
  };

  function toggleMod(skill: Skill, count?: number) {
    switch (skill.id) {
      case "swarm": {
        const swarm = count ? Math.max(MIN_SWARM, Math.min(MAX_SWARM, count)) : mods.swarm && !mods.max ? 0 : DEFAULT_SWARM;
        return setModsAnd({ ...mods, swarm, max: false }, "swarm", swarm > 0);
      }
      case "maxswarm": {
        const max = !mods.max;
        return setModsAnd({ ...mods, max, swarm: max ? MAX_SWARM : 0 }, "maxswarm", max);
      }
      case "megacook":
        return setModsAnd({ ...mods, mega: !mods.mega }, "megacook", !mods.mega);
      case "cook":
        return setModsAnd({ ...mods, cook: !mods.cook }, "cook", !mods.cook);
      case "overtime":
        return setModsAnd({ ...mods, overtime: !mods.overtime }, "overtime", !mods.overtime);
      default:
        return undefined;
    }
  }

  /** The next send jumps the queue: set by Ctrl+Shift+Enter, read once by send. */
  const sendNow = useRef(false);

  // A quote lands under what's already typed, with an empty line to write on; an edit replaces it.
  const lastInsert = useRef(props.insert?.n ?? 0);
  useEffect(() => {
    const ins = props.insert;
    if (!ins || ins.n === lastInsert.current) return;
    lastInsert.current = ins.n;
    setDraft((d) => (ins.mode === "edit" ? ins.text : `${d.trim() ? `${d.trimEnd()}\n\n` : ""}${ins.text}\n\n`));
    requestAnimationFrame(() => {
      const el = area.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
      el.scrollTop = el.scrollHeight;
    });
  }, [props.insert]);

  async function send(words: string, withMods: Mods, agent?: { skill: AgentSkill; args: string }) {
    const now = sendNow.current;
    sendNow.current = false;
    const sent = await props.onSend({ words, keys: keys.current, mods: withMods, images: images.map((i) => i.path), skill: agent?.skill, args: agent?.args, voice: spoke.current }, now);
    if (!sent) return;
    spoke.current = undefined;
    setDraft("");
    // The project keeps no copy of words already sent, or they'd come back next time the box opens.
    saved.current = "";
    onPatch.current({ draft: undefined });
    setMods(NO_MODS);
    setImages([]);
    keys.current = [];
  }

  function submit(chosen?: Opt) {
    const text = draft.trim();
    if (!text) return;
    const picked = chosen ?? list[highlight];
    const first = text.split(/\s/)[0] ?? "";
    const exact = parseCommand(text);
    if (!exact) return void send(text, mods);
    // Sweatshop's own skills first, then the agent's by exact name, then whatever the menu shows.
    const agent = exact === "unknown" ? parseAgentCommand(text, props.agentSkills.skills) : undefined;
    if (agent) return void send(text, mods, agent);
    if (exact === "unknown" && picked?.kind === "agent") return void send(text, mods, { skill: picked.skill, args: text.slice(first.length).trim() });
    const command = exact === "unknown" && picked?.kind === "sweat" ? parseCommand(text, picked.skill) : exact;
    // `/src/app.ts is broken` is an order about a path, not a skill.
    if (command === "unknown" && first.indexOf("/", 1) > 0) return void send(text, mods);
    if (command === "unknown" || !command) return props.onToast(`No skill called ${first}.`);
    const { skill, count, rest } = command;
    if (skill.id === "btw") {
      if (!rest) return props.onToast("Type your question after /btw.");
      setDraft("");
      setHighlight(0);
      return props.onBtw(rest);
    }
    setDraft("");
    setHighlight(0);
    if (!skill.mod) return props.onSkill(skill.id);
    toggleMod(skill, count);
    // `/swarm 6 add caching` turns the swarm on and sends the order in one go.
    if (rest) {
      const swarm = skill.id === "swarm" ? Math.max(MIN_SWARM, Math.min(MAX_SWARM, count ?? DEFAULT_SWARM)) : mods.swarm;
      void send(rest, { ...mods, swarm: skill.id === "maxswarm" ? MAX_SWARM : swarm, max: skill.id === "maxswarm" || (skill.id !== "swarm" && mods.max), mega: mods.mega || skill.id === "megacook", cook: mods.cook || skill.id === "cook", overtime: mods.overtime || skill.id === "overtime" });
    }
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (list.length) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const step = e.key === "ArrowDown" ? 1 : -1;
        setHighlight((highlight + step + list.length) % list.length);
        return;
      }
      if (e.key === "Tab") {
        e.preventDefault();
        const opt = list[highlight];
        if (opt) setDraft(`${optCmd(opt)} `);
        return;
      }
    }
    if (e.key === "Escape") {
      if (menu) {
        e.stopPropagation();
        return setMenu(undefined);
      }
      if (draft.startsWith("/")) {
        e.stopPropagation();
        return setDraft("");
      }
      return;
    }
    const mod = e.ctrlKey || e.metaKey;
    // Ctrl+Shift+Enter (Cmd on a Mac) sends now: past the queue, stopping the foreman if it's busy.
    if (e.key === "Enter" && mod && e.shiftKey) {
      e.preventDefault();
      sendNow.current = true;
      return submit();
    }
    const sends = props.sendKey === "modEnter" ? e.key === "Enter" && mod : e.key === "Enter" && !e.shiftKey && !mod;
    if (sends) {
      e.preventDefault();
      return submit();
    }
    if (e.key.length !== 1 || e.ctrlKey || e.metaKey || e.altKey) return;
    if (!e.getModifierState("CapsLock")) return props.onTyped();
    const now = Date.now();
    const dt = now - lastKey.current;
    lastKey.current = now;
    keys.current = [...keys.current.filter((t) => now - t < KEY_WINDOW_MS), now].slice(-MAX_KEYS_KEPT);
    // Typing a skill's name isn't anger; the order after it is.
    if ((draft.startsWith("/") && !/\s/.test(draft)) || (e.key === "/" && !draft)) return props.onTyped();
    const points = keyAnger(e.key, draft, dt);
    if (!points) return props.onTyped();
    const box = area.current?.getBoundingClientRect();
    const lines = draft.split("\n");
    const at = box
      ? { x: box.left + 16 + Math.min(textWidth(lines.at(-1) ?? ""), box.width - 36), y: box.top + 14 + Math.min(lines.length - 1, 1) * 22 + 10 }
      : { x: 0, y: 0 };
    props.onAngryKey(points, at);
  }

  useEffect(() => {
    const read = (e: globalThis.KeyboardEvent) => setCaps(e.getModifierState("CapsLock"));
    window.addEventListener("keydown", read);
    window.addEventListener("keyup", read);
    return () => {
      window.removeEventListener("keydown", read);
      window.removeEventListener("keyup", read);
    };
  }, []);

  const onToast = useRef(props.onToast);
  onToast.current = props.onToast;
  const onDropFiles = useRef(props.onDropFiles);
  onDropFiles.current = props.onDropFiles;

  const imagesNow = useRef(images);
  imagesNow.current = images;

  function attach(paths: string[]) {
    const now = imagesNow.current;
    const added = paths.filter((p) => !now.some((i) => i.path === p)).slice(0, MAX_IMAGES - now.length);
    if (added.length < paths.length) onToast.current(`An order takes at most ${MAX_IMAGES} pictures.`);
    if (!added.length) return;
    imagesNow.current = [...now, ...added.map((path) => ({ path }))];
    setImages(imagesNow.current);
    for (const path of added) {
      imagePreview(path).then(
        (url) => setImages((list) => list.map((i) => (i.path === path ? { ...i, url } : i))),
        (e: unknown) => {
          setImages((list) => list.filter((i) => i.path !== path));
          onToast.current(errorText(e));
        },
      );
    }
  }

  async function pickImages() {
    try {
      const picked = await openDialog({ multiple: true, title: "Pictures for the foreman", filters: [{ name: "Pictures", extensions: ["png", "jpg", "jpeg", "gif", "webp"] }] });
      attach((Array.isArray(picked) ? picked : picked ? [picked] : []).filter((p): p is string => typeof p === "string"));
    } catch (e) {
      props.onToast(errorText(e));
    }
  }

  /** A screenshot pasted with Ctrl+V goes with the order like an attached picture. */
  function onPaste(e: ClipboardEvent<HTMLTextAreaElement>) {
    const files = [...e.clipboardData.items].filter((i) => i.kind === "file" && i.type.startsWith("image/")).map((i) => i.getAsFile());
    if (!files.length) return;
    e.preventDefault();
    for (const file of files) {
      if (!file) continue;
      file
        .arrayBuffer()
        .then((buf) => savePaste(new Uint8Array(buf)))
        .then(
          (path) => attach([path]),
          (err: unknown) => props.onToast(`Couldn't paste that picture: ${errorText(err)}`),
        );
    }
  }

  // Files dragged in from the desktop: pictures ride with the order, the rest go into the project.
  useEffect(() => {
    let stop: (() => void) | undefined;
    let live = true;
    try {
      getCurrentWebview()
        .onDragDropEvent((event) => {
          const drag = event.payload;
          if (drag.type === "enter" || drag.type === "over") setDragging(true);
          else if (drag.type === "leave") setDragging(false);
          else {
            setDragging(false);
            const pictures = drag.paths.filter((p) => PICTURE.test(p));
            const others = drag.paths.filter((p) => !PICTURE.test(p));
            if (pictures.length) attach(pictures);
            if (others.length)
              void onDropFiles.current(others).then((line) => {
                if (line) setDraft((d) => (d.trim() ? `${d.trimEnd()}\n${line}` : line));
              });
          }
        })
        .then(
          (unlisten) => (live ? (stop = unlisten) : unlisten()),
          () => undefined,
        );
    } catch {
      // Outside the desktop app (tests, the browser) there is nothing to drop from.
    }
    return () => {
      live = false;
      stop?.();
    };
  }, []);

  const tokens = [
    mods.max ? { id: "maxswarm" as const, t: "/maxswarm ×16" } : mods.swarm ? { id: "swarm" as const, t: `/swarm ×${mods.swarm}` } : undefined,
    mods.mega && { id: "megacook" as const, t: "/megacook" },
    mods.cook && { id: "cook" as const, t: "/cook" },
    mods.overtime && { id: "overtime" as const, t: "/overtime" },
  ].filter((t): t is { id: "swarm" | "maxswarm" | "megacook" | "cook" | "overtime"; t: string } => Boolean(t));

  const placeholder = project.foreman
    ? fresh
      ? "What needs doing? Type an order, or / for skills…"
      : project.bot
        ? `Talk to ${project.foreman.badge}, or type / for skills…`
        : project.team
          ? `Give ${project.foreman.badge} (PM) an order, or type / for skills…`
        : "Give the foreman an order, or type / for skills…"
    : "Waiting for the new foreman…";

  return (
    <div className={`composer-zone${fresh ? " centred" : ""}`}>
      <div className="composer-inner">
        {fresh && (
          <div className="fresh-title msgin">
            <div className="disp it">What are we breaking today?</div>
            <div className="dim">Pick a project and branch above the box, or choose No project and just chat.</div>
          </div>
        )}
        {props.btw && <BtwCard btw={props.btw} onClose={props.onCloseBtw} onToast={props.onToast} />}
        {props.ask && !busy && <AskCard key={props.ask.id} ask={props.ask.ask} who={props.ask.who} onAnswer={props.ask.onAnswer} onDismiss={props.ask.onDismiss} />}
        {props.queued.length > 0 && <QueueStack queued={props.queued} actions={props.onQueue} sendNowKey={showCombo("Mod+Shift+Enter")} />}
        {!fresh && <Tips project={project} busy={busy} focused={focused} crewHired={Boolean(showDock && shift?.crew.length)} shutUpKey={props.shutUpKey} voice={Boolean(props.voice)} />}
        <div ref={props.boxRef} className={`box ${props.boxClass}${dragging ? " dropping" : ""}`} style={{ borderColor: raging ? CAPS_BORDER : ["#463D33", "#FF9F1CB3", "#FF5A1F", "#FF1F3D"][level], boxShadow: raging ? `${GLOW[level]}, ${CAPS_GLOW}` : GLOW[level] }}>
          {dragging && (
            <div className="drop-hint" aria-hidden>
              <strong>Drop it.</strong> Pictures go with your order; other files are copied into {project.root ? (project.machine ? `the folder on ${project.machine.name}` : "the project folder") : "the project once you pick one"}.
            </div>
          )}
          {menuOpen && (
            <div className="pop-menu skills-menu" role="listbox" aria-label="Skills">
              {list.map((o, i) => (
                <Fragment key={`${o.kind}:${optCmd(o)}`}>
                  {o.kind === "agent" && list[i - 1]?.kind !== "agent" && <span className="skills-head">{agentLabel} skills</span>}
                  <div
                    role="option"
                    aria-selected={i === highlight}
                    className={`skill-opt${i === highlight ? " on" : ""}`}
                    ref={i === highlight ? (el) => el?.scrollIntoView({ block: "nearest" }) : undefined}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      submit(o);
                    }}
                  >
                    {o.kind === "sweat" ? <Stroke d={o.skill.icon} size={15} /> : <AgentLogo provider={project.provider} size={15} />}
                    <span className="mono strong cmd">{optCmd(o)}</span>
                    <span className="dim small ellipsis grow">{o.kind === "sweat" ? o.skill.desc : o.skill.desc ?? `${agentLabel}'s own skill`}</span>
                    {o.kind === "sweat" && o.skill.cost > 0 && <span className="mono heat-cost">+{o.skill.cost}°</span>}
                  </div>
                </Fragment>
              ))}
              {draft === "/" && props.agentSkills.loading && (
                <>
                  <span className="skills-note">Asking {agentLabel} for its skills…</span>
                  <Skeleton rows={3} icon label={`Asking ${agentLabel} for its skills`} />
                </>
              )}
              {draft === "/" && props.agentSkills.error && <span className="skills-note">Couldn't list {agentLabel}'s skills: {props.agentSkills.error}</span>}
              <span className="hint">↑↓ choose · Tab completes · Enter uses · Esc closes</span>
            </div>
          )}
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
          {showDock && shift && project.foreman && (
            <Dock
              shift={shift}
              folder={project.folder}
              rage={accent}
              now={props.now}
              depts={project.depts}
              reporting={props.reporting}
              warned={project.warned}
              burnHistory={props.burnHistory}
              onOpen={props.onOpenHelper}
              onSlipFinished={props.onSlipFinished}
            />
          )}
          {fresh && (
            <Pickers
              project={project}
              recent={props.recent}
              open={menu === "folder" || menu === "branch" || menu === "crew" ? menu : undefined}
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
              crew={props.crew}
            />
          )}
          {images.length > 0 && (
            <div className="thumbs">
              {images.map((img) => (
                <span key={img.path} className="thumb" title={folderName(img.path)}>
                  {img.url ? <img src={img.url} alt={folderName(img.path)} /> : <SkeletonBlock label="Loading the picture" />}
                  <button type="button" aria-label="Remove picture" onClick={() => setImages(images.filter((i) => i.path !== img.path))}>
                    ×
                  </button>
                </span>
              ))}
            </div>
          )}
          <label htmlFor="order" className="sr-only">
            Order for the foreman
          </label>
          <textarea
            id="order"
            ref={area}
            value={draft}
            rows={2}
            placeholder={placeholder}
            disabled={!project.foreman}
            onChange={(e) => {
              setDraft(e.target.value);
              setHighlight(0);
            }}
            onKeyDown={onKeyDown}
            onMouseDown={(e) => setCaps(e.getModifierState("CapsLock"))}
            onPaste={onPaste}
            onFocus={() => setFocused(true)}
            onBlur={() => {
              setFocused(false);
              keepDraft();
            }}
          />
          <div className="box-foot">
            <button type="button" className="img-btn" aria-label="Attach pictures" title="Attach pictures" onClick={() => void pickImages()}>
              <Stroke d={ICON.image} size={17} />
            </button>
            <button
              type="button"
              className="model-chip"
              data-menu
              aria-expanded={menu === "model"}
              title="Agent, model and reasoning"
              onClick={() => setMenu(menu === "model" ? undefined : "model")}
            >
              <AgentLogo provider={project.provider} size={14} />
              <span className="sr-only">{PROVIDERS[project.provider].label}</span>
              {modelLabel(project)}
              <Stroke d={ICON.up} size={10} width={2.5} />
            </button>
            {tokens.length > 0 && (
              <span className="mods">
                {tokens.map((t) => (
                  <span key={t.id} className="mono mod-token">
                    {t.t}
                    <button
                      type="button"
                      aria-label={`Remove ${t.t}`}
                      onClick={() => {
                        const off: Partial<Mods> =
                          t.id === "swarm" || t.id === "maxswarm" ? { swarm: 0, max: false } : t.id === "megacook" ? { mega: false } : { [t.id]: false };
                        setMods({ ...mods, ...off });
                      }}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </span>
            )}
            <span className="grow" />
            <VoiceStatus state={voice.state} now={props.now} />
            {raging && voice.state.step === "idle" && (
              <span className="rage-on" role="status">
                <AngryFlame size={13} />
                RAGE MODE
              </span>
            )}
            {props.voice && (
              <span ref={micRef} className="mic-wrap">
                <MicButton voice={voice} keyLabel={showCombo(props.voice.key)} />
              </span>
            )}
            {!fresh && (
              <button type="button" className={`floor-btn${props.floorOpen ? " on" : ""}`} aria-pressed={props.floorOpen} title="Open the floor: watch the foreman and crew" onClick={props.onToggleFloor}>
                <Stroke d={ICON.floor} size={15} width={2.2} />
                Floor
              </button>
            )}
            {busy && draft.trim() && (
              <button type="button" className="send-btn ready queue-btn" aria-label={`Queue it (${sendLabel})`} title={`Queue it: sent when the foreman is done (${sendLabel})`} onClick={() => submit()}>
                <Stroke d={ICON.send} size={17} width={2.4} />
              </button>
            )}
            {busy ? (
              <button type="button" className={`stop-btn${level >= 2 ? " hot" : ""}`} disabled={props.stopping} aria-label={`${LEVELS[level].stop} (${showCombo(props.shutUpKey)})`} title={`${LEVELS[level].stop} (${showCombo(props.shutUpKey)})`} onClick={props.onStop}>
                <span />
              </button>
            ) : (
              <button
                type="button"
                className={`send-btn${draft.trim() ? " ready" : ""}`}
                disabled={!draft.trim() || !project.foreman}
                aria-label={`Send (${sendLabel})`}
                title={`Send (${sendLabel})`}
                onClick={() => submit()}
              >
                <Stroke d={ICON.send} size={17} width={2.4} />
              </button>
            )}
          </div>
        </div>
        {!fresh && (
          <div className="box-note">
            {props.note ? (
              <span className="ellipsis toast">{props.note}</span>
            ) : (
              <>
                <WorkingOn project={project} swarm={mods.swarm} />
                {props.crew && (
                  <span className="crew-note-wrap" data-menu>
                    <button type="button" className={`crew-note${menu === "crew" ? " on" : ""}`} aria-expanded={menu === "crew"} title="Standard crew, or a bot team run by a PM bot" onClick={() => setMenu(menu === "crew" ? undefined : "crew")}>
                      {props.crew.label}
                    </button>
                    {menu === "crew" && (
                      <div className="pop-menu chip-menu pi right">
                        <CrewMenu crew={props.crew} onDone={() => setMenu(undefined)} />
                      </div>
                    )}
                  </span>
                )}
              </>
            )}
          </div>
        )}
        {fresh && props.note && <div className="box-note centre toast">{props.note}</div>}
      </div>
    </div>
  );
}

/** The box while Caps Lock is on: red hot, whatever the gauge says. */
const CAPS_BORDER = "#FF2A1F";
const CAPS_GLOW = "0 0 0 2px #FF2A1F40, 0 -10px 40px #FF2A1F55, inset 0 -24px 40px -28px #FF2A1F88";

const GLOW = [
  "0 -6px 24px #A39A8E14",
  "0 0 0 1px #FF9F1C22, 0 -10px 36px #FF9F1C33",
  "0 0 0 3px #FF5A1F26, 0 -14px 48px #FF5A1F55",
  "0 0 0 3px #FF1F3D33, 0 -18px 64px #FF1F3D77, 0 0 30px #FF1F3D40",
];

/** Under the box once the foreman clocked in: which agent, where, and on what branch. These are fixed for the project. */
function BtwCard({ btw, onClose, onToast }: { btw: Btw; onClose: () => void; onToast: (text: string) => void }) {
  return (
    <div className="btw-card msgin" role="dialog" aria-label="Side question">
      <div className="btw-head">
        <span className="btw-tag">/btw</span>
        <span className="strong ellipsis grow">{btw.question}</span>
        <button type="button" className="close" aria-label="Close the side question" onClick={onClose}>
          ×
        </button>
      </div>
      <div className="btw-body scrolly">
        {btw.answer ? <Markdown text={btw.answer} onCopied={onToast} /> : !btw.error && <Skeleton rows={3} label="Thinking" />}
        {btw.error && <div className="btw-error">{btw.error}</div>}
      </div>
      <div className="tiny dim2">{btw.done ? "Not added to the chat. The foreman never saw this." : "Answering from what the foreman knows, without touching anything…"}</div>
    </div>
  );
}

function WorkingOn({ project, swarm }: { project: Project; swarm: number }) {
  const where = project.bot ? `Chat with ${project.name}` : project.noProject ? "No project" : project.machine ? project.root : homePath(project.root);
  const branch = project.noProject || !project.isRepo ? undefined : project.branch.mode === "stay" ? project.currentBranch : project.branch.branch;
  const worktree = project.branch.worktree && project.branch.mode !== "stay";
  return (
    <span className="working-on ellipsis">
      {project.machine && (
        <>
          <span className="row gap4 machine-name" title={`On ${project.machine.host}, over ssh`}>
            <Stroke d={ICON.server} size={11} />
            {project.machine.name}
          </span>
          <span className="sep">·</span>
        </>
      )}
      <span className="row gap4 minw0">
        <FolderMark name={project.noProject ? "" : folderName(project.root)} />
        <span className="mono ellipsis">{where}</span>
      </span>
      {branch && (
        <>
          <span className="sep">·</span>
          <span className={`row gap4 mono${worktree ? " wt-branch" : ""}`} title={worktree ? `Worktree on ${branch}` : `Branch ${branch}`}>
            <Stroke d={worktree ? ICON.worktree : ICON.branch} size={11} />
            {branch}
          </span>
        </>
      )}
      {worktree && <span className="wt">worktree</span>}
      {swarm > 0 && <span className="swarm-note">· asking for {swarm} helpers</span>}
    </span>
  );
}

/** The one-time hints about the message box and the crew; at most one shows at a time. */
function Tips(props: { project: Project; busy: boolean; focused: boolean; crewHired: boolean; shutUpKey: string; voice: boolean }) {
  const ordered = props.project.messages.some((m) => m.kind === "reply" && m.done);
  return (
    <>
      <Hint id="rage" ready={props.focused && !props.busy}>
        <kbd>Caps Lock</kbd> and <kbd>!!!</kbd> heat up the floor{props.voice ? ", and so does yelling into the mic" : ""}. Angrier orders score more.
      </Hint>
      <Hint id="shutUp" ready={props.busy}>
        <kbd>{showCombo(props.shutUpKey)}</kbd> or the stop button shuts everyone up, right now.
      </Hint>
      <Hint id="crew" ready={props.crewHired}>
        That's the crew the foreman hired. Click a helper to see what it did, or to pink-slip it.
      </Hint>
      <Hint id="skills" ready={ordered && !props.busy}>
        Type <kbd>/</kbd> for your agent's skills. <kbd>/btw</kbd> asks the foreman something on the side, even mid-order.
      </Hint>
    </>
  );
}

export type QueueActions = { remove: (index: number) => void; edit: (index: number, words: string) => void; sendNow: (index: number) => void };

const PENCIL = "M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4";
/** A lightning bolt: send this one now, past the queue. */
const BOLT = "M13 2L4 14h7l-1 8 9-12h-7z";

/**
 * Orders waiting their turn. With several, they fold into a stack of cards (click it to fan them
 * out); each card can be changed, sent now (stopping the foreman) or dropped.
 */
function QueueStack({ queued, actions, sendNowKey }: { queued: string[]; actions: QueueActions; sendNowKey: string }) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<{ index: number; words: string }>();
  const save = () => {
    if (editing && editing.words.trim()) actions.edit(editing.index, editing.words.trim());
    setEditing(undefined);
  };
  if (queued.length > 1 && !open)
    return (
      <button type="button" className="queue-stack stacked msgin" aria-expanded={false} title="Show every queued order" onClick={() => setOpen(true)}>
        <span className="queue-count">{queued.length} queued</span>
        <span className="queue-next ellipsis">
          <span className="dim2">Next:</span> {queued[0]}
        </span>
        <Stroke d={ICON.down} size={13} width={2.4} />
      </button>
    );
  return (
    <div className="queue-stack msgin" aria-label="Queued orders">
      {queued.length > 1 && (
        <button type="button" className="queue-head" aria-expanded onClick={() => setOpen(false)}>
          <span className="queue-count">{queued.length} queued</span>
          <span className="grow" />
          <span className="dim2">Fold</span>
          <span style={{ transform: "rotate(180deg)", display: "grid" }}>
            <Stroke d={ICON.down} size={13} width={2.4} />
          </span>
        </button>
      )}
      {queued.map((words, i) => (
        <div key={i} className="queue-row">
          <span className="queue-tag">{i === 0 ? "Next" : `#${i + 1}`}</span>
          {editing?.index === i ? (
            <input
              className="queue-edit"
              autoFocus
              aria-label="Change this queued order"
              value={editing.words}
              onChange={(e) => setEditing({ index: i, words: e.target.value })}
              onBlur={save}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  save();
                } else if (e.key === "Escape") {
                  e.stopPropagation();
                  setEditing(undefined);
                }
              }}
            />
          ) : (
            <span className="queue-words ellipsis">{words}</span>
          )}
          {editing?.index !== i && (
            <button type="button" className="queue-icon" aria-label="Change this order" title="Change this order" onClick={() => setEditing({ index: i, words })}>
              <Stroke d={PENCIL} size={13} width={2} />
            </button>
          )}
          <button type="button" className="queue-icon hot" aria-label="Send this now" title={`Send now: stops the foreman and sends this one at once. ${sendNowKey} does the same from the box.`} onClick={() => actions.sendNow(i)}>
            <Stroke d={BOLT} size={14} width={2} />
          </button>
          <button type="button" className="queue-icon" aria-label="Remove from the queue" title="Remove from the queue" onClick={() => actions.remove(i)}>
            <Stroke d="M6 6l12 12M18 6L6 18" size={11} width={2.4} />
          </button>
        </div>
      ))}
    </div>
  );
}
