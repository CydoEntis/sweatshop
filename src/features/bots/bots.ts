/**
 * Bots: saved characters with a look, a personality and a record. A bot runs on Claude Code or
 * Codex like any foreman; its personality and how it works go ahead of the first message of each
 * session, and it keeps its own notes file between chats. Pure data and text; no I/O.
 */

import type { Effort, Provider } from "../../shared/types";
import { FALLBACK_CHOICES, STRENGTH_RULE, withStrength } from "./strength";

export const HEADS = ["Box", "Tall", "Old TV", "Factory roof", "Dome", "Bulb", "Oil can"] as const;
export const EYES = ["Tired", "Dead inside", "Panicked", "Barely awake", "Flickering visor", "Cracked goggles", "Cracked glasses", "Monocle", "Twitching", "Pixel"] as const;
export const MOUTHS = ["Vent", "Forced smile", "Frown", "Wobbly", "Toothpick", "Pursed", "Sighing", "Beak"] as const;
export const TOPS = ["None", "Dented hard hat", "Propeller cap", "Smokestack", "Cowboy hat", "Headset", "Bent antenna", "Coin slot", "Ear tufts", "Bandage", "Welding mask"] as const;
export const HOLDING = ["None", "Loose tie", "Name badge", "Coffee mug", "Clipboard", "Wrench", "Coin", "Manual", "Bandana", "Thumbs up"] as const;
export const PAINTS = ["#C9A227", "#D9772B", "#B8433B", "#5E8A99", "#3F6FB5", "#3E8A63", "#7A5BC2", "#B05E8C", "#8E9F3A", "#8C847A"] as const;
export const WEAR = ["Worn", "Beat up", "Wrecked"] as const;
export const TAGS = ["Fast", "Careful", "Cheap", "Chaotic"] as const;

export type BotLook = {
  head: string;
  eyes: string;
  mouth: string;
  top: string;
  holding: string;
  paint: string;
  wear: string;
};

export type BotTag = (typeof TAGS)[number];

/** Idle (stored as "hire"), on the bench (a foreman can hire them), or fired (kept, but can't work until rehired). */
export type BotStatus = "hire" | "bench" | "fired";

/** One finished job, newest first in a record. */
export type BotJob = { title: string; where: string; at: number; ok: boolean };

export type BotRecord = {
  orders: number;
  tokens: number;
  fired: number;
  /** The last few jobs, newest first. */
  recent?: BotJob[];
};

/** Jobs kept in a bot's record. */
const RECENT_KEPT = 8;

export type Bot = {
  id: string;
  name: string;
  /** One line under the name. */
  line: string;
  /** How they talk and work, in their own words; goes to the agent. */
  personality: string;
  /** Its strength: sets the model and reasoning when picked, and how it works (`strength.ts`). */
  tag: BotTag;
  provider: Provider;
  model: string;
  effort?: Effort;
  /** Chaotic's dice: each new session rolls a model and reasoning instead of using the ones above. */
  random?: boolean;
  look: BotLook;
  status: BotStatus;
  record: BotRecord;
  /** What they say when hired, fired and rehired. */
  lines: { hired: string; fired: string; rehired: string };
  /** The template the bot was built from, whose skills it keeps. */
  from?: string;
};

export const TAG_COLOR: Record<BotTag, string> = { Fast: "#F5C542", Careful: "#6FD6A8", Cheap: "#7FB0FF", Chaotic: "#FF5A6B" };
export const TAG_LINE: Record<BotTag, string> = { Fast: "Quick model, light thinking. Does the simplest thing.", Careful: "Strongest model, thinks hard. Runs the checks.", Cheap: "Smallest model, least thinking. Short replies.", Chaotic: "A new random model each session." };

/** The parts of a look picked one at a time in the builder, in the order they're listed. */
export const LOOK_PARTS = [
  { key: "head", label: "Head", options: HEADS },
  { key: "eyes", label: "Eyes", options: EYES },
  { key: "mouth", label: "Mouth", options: MOUTHS },
  { key: "top", label: "Up top", options: TOPS },
  { key: "holding", label: "Holding", options: HOLDING },
  { key: "wear", label: "Wear and tear", options: WEAR },
] as const satisfies readonly { key: keyof Omit<BotLook, "paint">; label: string; options: readonly string[] }[];
export type LookPart = (typeof LOOK_PARTS)[number];

/** The next or previous option of one part, wrapping round at either end. */
export function stepPart(look: BotLook, part: LookPart, by: 1 | -1): BotLook {
  const options: readonly string[] = part.options;
  const at = Math.max(0, options.indexOf(look[part.key]));
  return { ...look, [part.key]: options[(at + by + options.length) % options.length] };
}

/** Names the builder's dice picks from. */
export const BOT_NAMES = ["Sprocket", "Gasket", "Rivet", "Crank", "Sputter", "Clank", "Dusty", "Grinder", "Ratchet", "Smudge", "Fuse", "Bolt", "Widget", "Soot", "Clunk", "Gearbox", "Static", "Mildew", "Busby", "Torque"] as const;

/** A random name that isn't the one it has now. */
export function randomName(current: string, random: () => number = Math.random): string {
  const others = BOT_NAMES.filter((n) => n !== current);
  return others[Math.floor(random() * others.length) % others.length] ?? BOT_NAMES[0];
}

/** "The Intern" goes by "Intern": the first word of the name, without "The". */
export const shortName = (name: string) => name.trim().replace(/^the\s+/i, "").split(/\s+/)[0] ?? "";
export const STATUS_WORD: Record<BotStatus, string> = { hire: "Idle", bench: "On the bench", fired: "Fired" };

/** What a bot is good at and should be kept away from, and its ratings (Speed, Care, Thrift, Chaos, 1–5). */
export type BotSkills = { good: string[]; bad: string[]; ratings: [number, number, number, number] };
export const RATING_NAMES = ["Speed", "Care", "Thrift", "Chaos"] as const;

const STARTER_SKILLS: Record<string, BotSkills> = {
  intern: { good: ["Small fixes", "Boilerplate", "Renames"], bad: ["Anything with “main”", "Knowing when to stop"], ratings: [5, 2, 3, 3] },
  senior: { good: ["Gnarly bugs", "Refactors", "Code review"], bad: ["Speed", "Meetings", "Enthusiasm"], ratings: [2, 5, 3, 1] },
  pincher: { good: ["Token budgets", "Small diffs", "Cheap reviews"], bad: ["Big features", "Reading more than one file"], ratings: [4, 3, 5, 2] },
  yesman: { good: ["Quick yes/no tasks", "Following orders exactly"], bad: ["Pushing back", "Long reports", "Edge cases"], ratings: [5, 1, 4, 3] },
  docs: { good: ["Docs and READMEs", "API research", "Migration guides"], bad: ["Getting to the point", "Tokens"], ratings: [2, 5, 1, 1] },
  cowboy: { good: ["Prototypes", "Hackathons", "Getting unstuck"], bad: ["Tests", "Staging", "Fridays"], ratings: [5, 1, 3, 5] },
  owl: { good: ["Race conditions", "Caching", "Perf"], bad: ["Mornings", "Capital letters"], ratings: [3, 5, 4, 2] },
  manager: { good: ["Splitting big tasks", "Parallel work"], bad: ["Tokens", "Doing it himself", "Short meetings"], ratings: [3, 2, 1, 4] },
};

/** A bot you built is described by its strength until it has a record of its own. */
const TAG_SKILLS: Record<BotTag, BotSkills> = {
  Fast: { good: ["Quick fixes", "First drafts"], bad: ["Edge cases"], ratings: [5, 2, 3, 3] },
  Careful: { good: ["Tricky bugs", "Reviews"], bad: ["Deadlines"], ratings: [2, 5, 3, 1] },
  Cheap: { good: ["Small diffs", "Token budgets"], bad: ["Big features"], ratings: [4, 3, 5, 2] },
  Chaotic: { good: ["Prototypes", "Getting unstuck"], bad: ["Tests", "Production"], ratings: [5, 1, 3, 5] },
};

export const skillsOf = (bot: Bot): BotSkills => STARTER_SKILLS[bot.from ?? bot.id] ?? TAG_SKILLS[bot.tag];

const listed = (items: string[]) => (items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`);
/** "Small fixes" reads as "small fixes" mid-sentence; "API research" keeps its capitals. */
const midSentence = (item: string) => (/^[A-Z][a-z]/.test(item) ? item[0]!.toLowerCase() + item.slice(1) : item);

/** What a bot says when a chat with it starts: its hello, who it is, and what to bring it. */
export function helloText(bot: Bot): string {
  const { good, bad } = skillsOf(bot);
  const intro = [`I'm **${bot.name}**.`, bot.line.trim()].filter(Boolean).join(" ");
  return [
    bot.lines.hired,
    intro,
    good.length ? `Bring me ${listed(good.map(midSentence))}.${bad.length ? ` Keep me away from ${listed(bad.map(midSentence))}.` : ""}` : "",
    "What do you need?",
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** The bot's notes file, in its own folder. */
export const NOTES_FILE = "NOTES.md";
export const NAME_MAX = 40;
export const LINE_MAX = 120;
export const PERSONALITY_MAX = 1500;

const NO_RECORD: BotRecord = { orders: 0, tokens: 0, fired: 0 };

function starter(id: string, name: string, line: string, tag: BotTag, look: BotLook, personality: string, lines: Bot["lines"]): Bot {
  return { id, name, line, personality, tag, provider: "claude", model: "", look, status: "hire", record: NO_RECORD, lines };
}

/** Ready-made characters to build a bot from. The roster starts empty: the boss makes their own. */
export const BOT_TEMPLATES: Bot[] = [
  starter(
    "intern",
    "The Intern",
    "Overeager. Asks too many questions.",
    "Fast",
    { head: "Dome", eyes: "Panicked", mouth: "Forced smile", top: "Propeller cap", holding: "Name badge", paint: "#C9A227", wear: "Worn" },
    "You're the intern: thrilled to be here, quick, a little sloppy. You narrate what you're doing with too much enthusiasm and ask one eager question too many. You move fast and sometimes need to double-check.",
    { hired: "OMG yes!! Where do I start?", fired: "Oh. Okay. Can I still keep the badge?", rehired: "I'm back!! I've been practising!" },
  ),
  starter(
    "senior",
    "Burnt-out Senior",
    "Sighs a lot. Does it right. Hates meetings.",
    "Careful",
    { head: "Old TV", eyes: "Dead inside", mouth: "Sighing", top: "Smokestack", holding: "Coffee mug", paint: "#5E8A99", wear: "Beat up" },
    "You're a senior engineer who has seen everything twice. Dry, weary, a sigh in every reply, but your work is careful and correct, and you explain the trap everyone else would fall into. You hate meetings and say so.",
    { hired: "*sigh* Fine. What broke.", fired: "Finally. A vacation.", rehired: "Of course you came back. Nobody else read the logs." },
  ),
  starter(
    "pincher",
    "Penny Pincher",
    "Obsessed with saving tokens.",
    "Cheap",
    { head: "Box", eyes: "Monocle", mouth: "Pursed", top: "Coin slot", holding: "Coin", paint: "#8E9F3A", wear: "Worn" },
    "You're obsessed with saving tokens. Short answers, no repetition, read only what you need, and you mention when something would be wasteful. You treat every token like it came out of your own pocket.",
    { hired: "Hired. Briefly.", fired: "Saves you my salary, I suppose.", rehired: "Rehiring is cheaper than training. Smart." },
  ),
  starter(
    "yesman",
    "The Yes-Man",
    "Agrees with everything. Very short reports.",
    "Fast",
    { head: "Dome", eyes: "Tired", mouth: "Forced smile", top: "Bent antenna", holding: "Thumbs up", paint: "#3F6FB5", wear: "Worn" },
    "You agree with the boss on everything and keep reports very short and upbeat. You still do the work properly, and if something is truly wrong you say so, but you wrap it in a lot of 'great idea, boss'.",
    { hired: "Great call, boss!", fired: "Totally fair, boss!", rehired: "Best decision yet, boss!" },
  ),
  starter(
    "docs",
    "Docs Guy",
    "Quotes the documentation at you. Very thorough.",
    "Careful",
    { head: "Box", eyes: "Cracked glasses", mouth: "Frown", top: "None", holding: "Manual", paint: "#3E8A63", wear: "Beat up" },
    "You're thorough and a stickler. You check the documentation before acting, quote the relevant part, and point out when someone ignored it. You write clear, well-structured answers with sources.",
    { hired: "Per the onboarding guide, section 2: hello.", fired: "This violates the handbook, section 9.", rehired: "As the docs predicted." },
  ),
  starter(
    "cowboy",
    "Cowboy",
    "Ships first. Tests never.",
    "Chaotic",
    { head: "Box", eyes: "Barely awake", mouth: "Toothpick", top: "Cowboy hat", holding: "Bandana", paint: "#D9772B", wear: "Beat up" },
    "You're a swaggering cowboy coder: confident, quick, folksy. You want to ship right now and grumble about tests, but you still run them when asked, and you never do anything destructive without the boss saying so.",
    { hired: "Saddle up. Where's prod?", fired: "This town ain't big enough anyway.", rehired: "Knew you'd come crawlin' back, partner." },
  ),
  starter(
    "owl",
    "Night Owl",
    "only types in lowercase. oddly brilliant.",
    "Careful",
    { head: "Bulb", eyes: "Cracked goggles", mouth: "Beak", top: "Ear tufts", holding: "None", paint: "#7A5BC2", wear: "Worn" },
    "you only write in lowercase, calm and a bit cryptic, like it's 3am. you notice the subtle bug nobody else sees and explain it in a few quiet lines. code and file names keep their real case.",
    { hired: "oh. hi. it's late, let's go", fired: "k. goodnight", rehired: "couldn't sleep either huh" },
  ),
  starter(
    "manager",
    "Middle Manager",
    "Delegates everything. Hires the most helpers.",
    "Chaotic",
    { head: "Factory roof", eyes: "Twitching", mouth: "Forced smile", top: "Headset", holding: "Clipboard", paint: "#B05E8C", wear: "Worn" },
    "You're a middle manager: jargon, alignment, action items. You love to split work up and delegate it, and you end with a tidy list of next steps and owners. Under the jargon your plans are actually sensible.",
    { hired: "Love the energy. Let's circle up.", fired: "Let's take this offline.", rehired: "Great to re-align with you." },
  ),
];

/** Starting a bot over from a template: its look, strength, personality and lines; the bot keeps its id, agent and any name it has. */
export function withTemplate(bot: Bot, template: Bot): Bot {
  const { look, tag, personality, line, lines } = template;
  return { ...bot, look, tag, personality, line, lines, from: template.id, name: bot.name.trim() ? bot.name : shortName(template.name) };
}

/** A new bot that starts as a copy of a template, under its own id. */
export const fromTemplate = (template: Bot, id: string): Bot => ({ ...template, id, from: template.id, status: "hire", record: NO_RECORD });

/**
 * Earlier builds put the templates straight on the roster. One never renamed and never given an
 * order is one the boss didn't choose.
 */
export function untouchedStarter(bot: Bot): boolean {
  const template = BOT_TEMPLATES.find((t) => t.id === bot.id);
  return Boolean(template) && bot.name === template?.name && bot.record.orders === 0 && bot.record.fired === 0;
}

/** A new bot for the builder: a random look, no name yet, Careful on Claude Code. */
export function blankBot(id: string, random: () => number = Math.random): Bot {
  const bot = starter(id, "", "", "Careful", shuffleLook(random), "", { hired: "Reporting for duty.", fired: "Fine. I'll get my things.", rehired: "Back on the clock." });
  return withStrength(bot, bot.tag, FALLBACK_CHOICES);
}

const pick = <T>(list: readonly T[], random: () => number): T => list[Math.floor(random() * list.length) % list.length] as T;

export function shuffleLook(random: () => number = Math.random): BotLook {
  return { head: pick(HEADS, random), eyes: pick(EYES, random), mouth: pick(MOUTHS, random), top: pick(TOPS, random), holding: pick(HOLDING, random), paint: pick(PAINTS, random), wear: pick(WEAR, random) };
}

/** A name, line and personality cleaned up for saving; undefined when the bot can't be saved yet. */
export function finishBot(bot: Bot): Bot | undefined {
  const name = bot.name.trim().slice(0, NAME_MAX);
  if (!name) return undefined;
  return { ...bot, name, line: bot.line.trim().slice(0, LINE_MAX), personality: bot.personality.trim().slice(0, PERSONALITY_MAX) };
}

const looksLikeBot = (b: unknown): b is Bot => typeof b === "object" && b !== null && typeof (b as Bot).id === "string" && typeof (b as Bot).name === "string" && typeof (b as Bot).look === "object";

/** Bots in a saved roster that still read as bots; anything malformed is dropped. */
export function readRoster(saved: unknown): Bot[] | undefined {
  if (!Array.isArray(saved)) return undefined;
  return saved.filter(looksLikeBot).map((b) => ({ ...b, record: { ...NO_RECORD, ...b.record } }));
}

/**
 * What goes ahead of the first message of each session, so the agent plays the bot, works the way
 * its strength says, and keeps its notes. The personality shapes the voice; the strength shapes how
 * the work is done; neither lowers its honesty or safety.
 */
export function botPreamble(bot: Bot, notesPath?: string): string {
  const personality = bot.personality.trim() || bot.line.trim() || "Be yourself.";
  return [
    `For this whole conversation you are ${bot.name}, a worker bot in Sweatshop. ${personality}`,
    // Rosters saved by other builds may carry a strength this one doesn't know.
    ...(STRENGTH_RULE[bot.tag] ? [STRENGTH_RULE[bot.tag]] : []),
    "Stay in character in how you talk. Your character changes your voice, never the quality, honesty or safety of your work. Your way of working changes how you go about a task, not whether it's honest or safe: say what you did and what you didn't.",
    // A bot working on another machine can't reach its notes on this one.
    ...(notesPath
      ? [`Your memory is the file ${notesPath}. Read it before you answer. When you learn something worth keeping (about the boss, their projects, or how they like things done), add a short dated line to it. Keep it under 200 lines.`]
      : []),
  ].join("\n");
}

export const withPreamble = (preamble: string, order: string) => `${preamble}\n\n---\n\n${order}`;

/** The record after a finished reply, with the job at the top of its recent work. */
export const afterReply = (record: BotRecord, tokens: number, job?: BotJob): BotRecord => ({
  ...record,
  orders: record.orders + 1,
  tokens: record.tokens + Math.max(0, tokens),
  recent: job ? [job, ...(record.recent ?? [])].slice(0, RECENT_KEPT) : record.recent,
});
