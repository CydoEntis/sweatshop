import { useEffect, useState, type RefObject } from "react";
import type { Bot } from "../features/bots/bots";
import type { Team } from "../features/bots/team";
import { pendingAsk } from "../features/chat/ask";
import { Chat } from "../features/chat/Chat";
import {
  Composer,
  type Btw,
  type Outgoing,
} from "../features/composer/Composer";
import type { SkillId } from "../features/composer/skills";
import type { SkillList } from "../features/composer/useAgentSkills";
import { currentShift } from "../features/crew/crew";
import { FloorDrawer } from "../features/crew/FloorDrawer";
import { bossName } from "../features/projects/floor";
import type {
  BranchPlan,
  Machine,
  Project,
  Provider,
  RageLevel,
  Settings,
} from "../shared/types";
import { NO_MODS } from "../shared/types";
import { useStableFn } from "../shared/useStableFn";

/** Space between where the chat stops and the top of the message box. */
const CHAT_GAP = 4;
/** The order Carry on sends after a restart or crash cut a reply off. */
const CARRY_ON =
  "You were cut off before you finished: Sweatshop stopped. Carry on from where you left off.";
/** Bots it takes to make a team: a PM and at least one more. */
const MIN_TEAM = 2;

export type Insert = { n: number; text: string; mode: "quote" | "edit" };

/** What the pane can do, for any project: it passes its own. */
export type PaneActions = {
  toast: (text: string) => void;
  toBox: (text: string, mode: Insert["mode"]) => void;
  openHelper: (projectId: string, helperId: string) => void;
  download: (projectId: string, top: string, path: string) => Promise<void>;
  send: (out: Outgoing, now?: boolean) => Promise<boolean>;
  pickSkill: (id: SkillId) => void;
  onMod: (id: SkillId, on: boolean) => void;
  shutUp: (projectId: string, keepQueue?: boolean) => Promise<void>;
  onAngryKey: (points: number, at: { x: number; y: number }) => void;
  onTyped: () => void;
  slip: (projectId: string, helperIds: string[]) => void;
  slipFinished: (projectId: string) => void;
  fireHelper: (projectId: string, helperId: string) => void;
  patch: (projectId: string, change: Partial<Project>) => void;
  pickFolder: (
    projectId: string,
    path: string,
    machine?: Machine,
  ) => Promise<void>;
  browse: (projectId: string) => Promise<void>;
  cloneRepo: (
    projectId: string,
    source: string,
    machine?: Machine,
    into?: string,
  ) => Promise<void>;
  pickCloneInto: () => Promise<void>;
  noProject: (projectId: string) => void;
  addMachine: () => void;
  dropFiles: (
    projectId: string,
    paths: string[],
  ) => Promise<string | undefined>;
  switchAgent: (projectId: string, provider: Provider, model: string) => void;
  setCrew: (projectId: string, team: Team | undefined) => void;
  openCrew: () => void;
  askBtw: (projectId: string, question: string) => Promise<void>;
  closeBtw: (projectId: string) => void;
  unqueue: (projectId: string, index: number) => void;
  requeue: (projectId: string, index: number, words: string) => void;
  sendQueuedNow: (projectId: string, index: number) => void;
  /** The foreman's question put away with Escape: the reply it came in. */
  putAskAway: (projectId: string, replyId: string) => void;
  compact: (projectId: string, focus?: string) => void;
  freshStart: (projectId: string) => void;
  clear: (projectId: string) => void;
};

type Props = {
  project: Project;
  bots: Bot[];
  settings: Settings;
  level: RageLevel;
  accent: string;
  mood: string;
  now: number;
  reporting: boolean;
  burnHistory: number[];
  busy: boolean;
  stopping: boolean;
  floorOpen: boolean;
  onToggleFloor: () => void;
  onCloseFloor: () => void;
  /** A passing note under the box. */
  note?: string;
  boxClass: string;
  boxRef: RefObject<HTMLDivElement | null>;
  recent: string[];
  cloning?: string;
  cloneInto: string;
  agentSkills: SkillList;
  btw?: Btw;
  insert?: Insert;
  queued: Outgoing[];
  /** The reply whose question the boss put away. */
  askAway?: string;
  act: PaneActions;
};

/** The open project: its chat, the message box, and the floor drawer beside them. */
export function ProjectPane(props: Props) {
  const {
    project,
    bots,
    settings,
    accent,
    level,
    now,
    reporting,
    floorOpen,
    act,
  } = props;
  const id = project.id;
  // Claude Code can stop one helper of a run here; Codex stops a helper only after its current command, and a run on another machine has no open input to ask through.
  const canFire = project.provider === "claude" && !project.team && !project.machine;
  const shift = currentShift(project);
  const pending = pendingAsk(project);
  const asking =
    pending && props.askAway !== pending.reply.id ? pending : undefined;
  const lookOf = (botId: string | undefined) =>
    bots.find((b) => b.id === botId)?.look;
  // The chat is memoised: its callbacks must stay the same ones, or every tick redraws it all.
  const openHelper = useStableFn((helperId: string) => act.openHelper(id, helperId));
  const download = useStableFn((top: string, path: string) => void act.download(id, top, path));
  const toast = useStableFn(act.toast);
  const quote = useStableFn((text: string) => act.toBox(text, "quote"));
  const edit = useStableFn((text: string) => act.toBox(text, "edit"));
  const compact = useStableFn(() => act.compact(id));
  const dismissRemind = useStableFn((replyId: string) => act.patch(id, { remindedAt: replyId }));
  const carryOn = useStableFn(() => void act.send({ words: CARRY_ON, keys: [], mods: NO_MODS, images: [] }));

  // The message box grows with the helpers bar and the draft; the chat keeps its last line above it.
  const [composerHeight, setComposerHeight] = useState(0);
  const { boxRef } = props;
  useEffect(() => {
    const zone = boxRef.current?.closest(".composer-zone");
    if (!zone) return;
    const watch = new ResizeObserver(() =>
      setComposerHeight(zone.getBoundingClientRect().height),
    );
    watch.observe(zone);
    return () => watch.disconnect();
  }, [boxRef, id]);

  return (
    <div className="main-row">
      <div className="chat-col">
        {(!project.fresh || project.bot) && (
          <Chat
            project={project}
            bot={bots.find((b) => b.id === project.bot)}
            accent={accent}
            shakeClass=""
            stopAbove={composerHeight + CHAT_GAP}
            onOpenHelper={openHelper}
            onDownload={download}
            onToast={toast}
            onQuote={quote}
            onEdit={edit}
            onCarryOn={carryOn}
            remindAt={settings.compactRemind}
            onCompact={compact}
            onDismissRemind={dismissRemind}
            heat={level}
            face={lookOf(project.bot ?? project.team?.pm)}
          />
        )}
        <Composer
          key={id}
          project={project}
          level={level}
          accent={accent}
          busy={props.busy}
          stopping={props.stopping}
          shift={shift}
          now={now}
          reporting={reporting}
          burnHistory={props.burnHistory}
          floorOpen={floorOpen}
          note={props.note}
          boxClass={props.boxClass}
          boxRef={boxRef}
          recent={props.recent}
          onToggleFloor={props.onToggleFloor}
          onSend={act.send}
          onSkill={act.pickSkill}
          onMod={act.onMod}
          onStop={() => void act.shutUp(id)}
          onCompact={(focus) => act.compact(id, focus)}
          onFresh={() => act.freshStart(id)}
          onClear={() => act.clear(id)}
          onAngryKey={act.onAngryKey}
          onTyped={act.onTyped}
          onOpenHelper={openHelper}
          onSlipFinished={() => act.slipFinished(id)}
          onFire={canFire ? (helperId) => void act.fireHelper(id, helperId) : undefined}
          onPatch={(change) => act.patch(id, change)}
          onFolder={(path, machine) => void act.pickFolder(id, path, machine)}
          onBrowse={() => void act.browse(id)}
          cloning={props.cloning}
          cloneInto={props.cloneInto}
          onClone={(source, machine, into) =>
            void act.cloneRepo(id, source, machine, into)
          }
          machines={settings.machines}
          onAddMachine={act.addMachine}
          onDropFiles={(paths) => act.dropFiles(id, paths)}
          onCloneInto={() => void act.pickCloneInto()}
          onNoProject={() => act.noProject(id)}
          onAgent={(provider: Provider, model: string) =>
            act.switchAgent(id, provider, model)
          }
          onBranch={(plan: BranchPlan) => act.patch(id, { branch: plan })}
          onSandbox={(mode) => act.patch(id, { sandbox: mode })}
          crew={
            project.bot
              ? undefined
              : {
                  label: project.team
                    ? `Bot team · ${project.foreman?.badge ?? "PM"}`
                    : "Standard crew",
                  team: Boolean(project.team),
                  canTeam:
                    bots.filter((b) => b.status !== "fired").length >= MIN_TEAM,
                  onStandard: () => project.team && act.setCrew(id, undefined),
                  onTeam: act.openCrew,
                }
          }
          onToast={act.toast}
          agentSkills={props.agentSkills}
          btw={props.btw}
          onBtw={(question) => void act.askBtw(id, question)}
          onCloseBtw={() => act.closeBtw(id)}
          insert={props.insert}
          queued={props.queued.map((o) => o.words)}
          onQueue={{
            remove: (i) => act.unqueue(id, i),
            edit: (i, words) => act.requeue(id, i, words),
            sendNow: (i) => act.sendQueuedNow(id, i),
          }}
          ask={
            asking && {
              id: asking.reply.id,
              ask: asking.ask,
              who: bossName(project),
              onAnswer: (text) =>
                void act.send({
                  words: text,
                  keys: [],
                  mods: NO_MODS,
                  images: [],
                }),
              onDismiss: () => act.putAskAway(id, asking.reply.id),
            }
          }
          sendKey={settings.keys.send}
          shutUpKey={settings.keys.shutUp}
          defaultMode={settings.permissionMode}
          voice={
            settings.voice.on
              ? {
                  key: settings.keys.voice,
                  shoutCaps: settings.voice.shoutCaps,
                }
              : undefined
          }
          onShout={act.onAngryKey}
        />
      </div>
      {floorOpen && !project.fresh && (
        <FloorDrawer
          project={project}
          shift={shift}
          rage={accent}
          mood={props.mood}
          now={now}
          reporting={reporting}
          onClose={props.onCloseFloor}
          onOpenHelper={openHelper}
          onSlip={(helperId) => act.slip(id, [helperId])}
          onFire={canFire ? (helperId) => void act.fireHelper(id, helperId) : undefined}
          face={project.team ? lookOf(project.team.pm) : undefined}
        />
      )}
    </div>
  );
}
