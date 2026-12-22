# Working on Sweatshop

A desktop app for rage prompting. Open a project, yell at its foreman, watch the crew sweat.

- **Each project is a floor** with one **foreman**: a Claude Code or Codex session in that
  folder, running your installed `claude` or `codex` program with your own login. You only
  ever talk to the foreman. Hit **+** to open one: pick a folder (or *No project* to just
  chat), the foreman, and a branch: as it is, a new branch, or an existing one, optionally
  in its own git worktree.
- **The foreman hires the crew.** Employees it starts clock in above the message box and
  on the **Floor**: their task, what they're doing right now, their tokens and burn rate, and
  a grade once they finish. Click one to read its whole session: what it said, every tool
  call, diffs and command output. Nobody can force a foreman to hire; `/swarm` asks, and the
  app says so when the foreman did it alone.
- **Agent, model and reasoning** are picked per floor from the chip in the message box: agents
  down the left, their models in the middle (search, star favourites, Ctrl+1–9), reasoning on
  the right. Picking the other agent's model switches the foreman over; the chat stays and the
  new agent gets a recap of it with your next order. Pictures can be attached to an order.
- **The sidebar** files each session under *Needs you*, *Working* or *Idle*, headed by what you
  last asked for, with its folder (in the project's own colour), branch or worktree and machine.
  Employees only show above the chat, so each card is one thing to click. Rest the pointer on one for everything about it; Ctrl+K opens the command palette. Machines sit
  at the bottom: click one to show only its projects.

## Rage

You don't pick how angry you are: you earn it. Caps Lock is the switch: typed normally, an order
is just an order. With Caps Lock on, the box turns red and shows RAGE MODE, and `!!!`, "NOWWWW"
and typing fast heat the floor while you type; sending adds more. The heat sets the level:

| Level | Heat | What Sweatshop adds to your order |
| --- | --- | --- |
| Calm | 0–24 | nothing |
| Stern | 25–49 | one plain instruction: ask at most one question, then decide |
| Livid | 50–74 | two shouted lines |
| UNHINGED | 75–100 | four shouted lines |

Your own words are never changed, so file names and code survive. The screen follows the
level: the line along the top thickens and reddens, the message box glows and shakes, a burner grows into
flames and embers. Hitting 100 is the boiling point. Every order earns itemised points, angry
orders right after a reply build a streak multiplier, and ranks run from "Mildly peeved" to
"Final boss". How much of this you see is one setting, in the title bar and in Settings → Look &
effects: Off (base colours only), Low (a first tint), Medium (up to orange, gentle flames, points),
High (everything, the default) or Extreme (taller flames, more embers, longer shakes, a burning
window edge). Rage scores the same at every level. All motion switches off under the system's
reduced-motion setting. On start-up the mascot smashes through a brick wall while the app loads
(about a second and a half; a click or key skips it); with effects Off or reduced motion the logo
just fades in.

### Achievements

85 of them, from "Clocked In" to the hidden ones, in bronze, silver, gold, legendary and
mythic. The mythic ones take months, or one perfect run. They
count orders, rage levels, boils, streaks, shut-ups, firings, bots, the mic and the hour you rage
at. Each one adds points to your score when it drops in. Click the score card at the foot of the
sidebar to see them all, with progress bars for the ones you're working toward. Progress is kept on this
computer. Share an earned one from its card: copy or save it as a picture, copy the words, or
start a post on X, Bluesky or Reddit.

### Voice orders

The mic button in the message box (or Ctrl+Shift+M, Cmd+Shift+M on a Mac) listens until you
press it again; hold it instead and letting go stops it. While it listens, a meter beside the
button moves with your voice, and your words are written into the box as you talk; when you stop,
the last few are finished off and it's yours to check before sending. Long orders are read in
pieces cut at your pauses, so the words keep up however long you talk. Speech is written down on your own computer by Whisper (the `base` model,
run in WebAssembly): nothing you say is sent anywhere. The model, about 80 MB, is downloaded from
Hugging Face the first time and kept after that. Yelling heats the floor like Caps Lock does,
and an order you mostly yelled comes out in capitals. Settings → General turns the mic button
and the capitals off.

## What changed

When the project is a git repository, each reply lists the files its order changed, with a
coloured badge for the file type and the lines added and removed. A change of up to 4 files and
600 lines shows its diffs right in the chat, with syntax highlighting; a bigger one lists its files
to click into. A diff compares the files just before the order with how the order left
them, so later work doesn't change it. Code blocks in replies are highlighted the same way.

## Notifications

When an order ends in a project or bot chat you aren't looking at, it gets a dot in the sidebar
(red when it failed or an employee did) and a card says so; clicking it opens the chat. "Needs you"
means it failed or the reply's last line is a question: the agents run without asking for
permission, so they never stop half way to ask. While Sweatshop is in the background a system
notification goes out and the taskbar icon flashes. Settings → Notifications picks where the cards
show up, which kinds you get (needs you, done, bot messages, achievements), how long they stay, and
whether there's a ding or a system notification; "Show me" plays a sample of each.

## Skills

Type `/` in the message box.

| Skill | What it does |
| --- | --- |
| `/swarm N`, `/maxswarm` | the next order asks the foreman to hire N (or 16) employees |
| `/megacook`, `/cook`, `/overtime` | the next order says: maximum effort; no questions; replace failed employees |
| `/shutup` (Esc) | stops the foreman and the whole crew at once |
| `/report` | every employee shows what it's on, for five seconds |
| `/review` | promotes the cheapest finished employee, pink-slips the failed ones |
| `/warning` | if the next shift has a failure, the foreman is fired automatically |
| `/departments` | tags employees by team, guessed from their tasks |
| `/scrap` | puts every file back as it was before your last order (git projects only) |
| `/cleanhouse` | pink-slips the crew and fires the foreman |
| `/btw question` | asks the foreman something on the side, even mid-order: a copy of its session with no tools answers, and nothing joins the chat |

Below Sweatshop's own, the menu lists the agent's skills for the project's folder: your skills,
the project's and your plugins' for Claude Code (plus `/compact`, `/context`, `/usage`, `/init`,
`/recap` and `/security-review`), and the skills `codex` reports for Codex. `/code-review the auth
module` runs that skill with the rest of the line as its input. Claude Code's interactive commands
(`/model`, `/config`, `/clear` and the like) aren't offered: Sweatshop has its own controls for
those. Listing Claude Code's commands runs its free `/context` command once per folder; nothing is
sent to the model.

Firing the foreman (the **Fire** chip, or `/cleanhouse`) asks them for a handover note first;
the next foreman gets it with your next order.

Inspired by the rage-prompting trend. Not affiliated with any streamer, OpenAI or Anthropic.

Codex is driven through `codex app-server`, the only Codex interface that reports the
employees a foreman starts; it is marked experimental by OpenAI and may change between Codex
releases.

## Bots

The sidebar's section switch (Sessions, Bots, Factory, Tickets, Pull requests) picks what the
column lists, with a dot on the closed switch when another section needs you. **Bots** lists your bots (on the bench, idle, fired), with a dot on the ones working
right now; right-click one to edit, bench, fire or rehire it. A bot is a saved character: a look, a
personality, which agent it runs on, and a record (orders, tokens burned, times fired, its last 8
jobs). **Build a bot** makes one on a single screen: a name (or a random one) and a tagline at the
top, then one of eight ready-made characters to start from; below, the portrait (Shuffle look, and
**Change the look** opens the parts, each with ◀ ▶) beside the strength, the agent · model ·
reasoning picker the message box uses, and the personality. What it says when hired, fired and
rehired folds away under **Their lines**. Hover or hold the portrait to see it rage. The hard-hat button
opens the Break Room: every bot grouped by where it is (on the clock, on the bench, idle, fired),
and for the one you pick, what it's doing now, what it's good at, its ratings and its recent work.
Projects stay on the standard crew unless you pick a bot team.

**Chat** opens a conversation with the bot. It runs in the bot's own folder in Sweatshop's data
folder, so a chat can't touch your projects. The first message of each session tells the agent who
it is playing and where its notes file (`NOTES.md` in that folder) is; the bot reads the notes and
adds to them, so it remembers you between chats. The personality changes how a bot talks, not the
quality or safety of its work.

**Strength** is how a bot works (`features/bots/strength.ts`). Picking one sets the bot's model and
reasoning from the agent's own list, and puts one working-style line in its preamble:

| Strength | Claude Code | Codex | Told to |
| --- | --- | --- | --- |
| Fast | Sonnet · low | Codex's default · low | do the simplest thing that works and say what it skipped |
| Careful | Opus · high | Codex's default · high | run the relevant tests and checks before saying it's done |
| Cheap | Haiku · lowest it takes | the first current model with "mini" in its id (else the default) · lowest it takes | keep replies and diffs short, read only what it needs |
| Chaotic | a random current model · a random level it takes | the same | try the unusual approach, say why, never gamble with files, data or git |

A level the model doesn't take moves to the nearest one it does; a family that isn't listed falls
back to the default model. Chaotic rolls when a session starts: a new chat with the bot, a team
put on a project (for its PM), and each team bot's new session on a project (kept in
`teamPicks` while that session lasts). A later session in the same chat keeps the chat's model,
since the boss may have picked it on the chip. Changing the model or reasoning by hand afterwards
keeps the strength but marks it Customised (and stops Chaotic's rolls); picking the strength again
puts its preset back. Bots saved before strengths did this keep their model and show as Customised.
Saving a bot with a new model updates its open chat from the next order.

**Fire** sends a bot to the Fired pile; it can't chat until you **Rehire** it, and **Fire for good**
removes it (its old chats stay readable).

**Bot teams.** The **Crew** choice on a project (above the box on a new one, under it once started,
or in the right-click menu) puts a bot team on it instead of the standard crew: a PM bot and up to 4
bots. The PM takes your orders and hands out tasks in `assign` blocks; Sweatshop runs those bots at
the same time in the project folder, each as its own agent with its own session, and gives the PM
their reports. That repeats for up to 3 rounds, then the PM answers you. Every bot is a full agent
run, so a team uses several times what one foreman does. Shut up stops the PM and every bot. Firing
the PM sends it to the Fired pile and puts the project back on the standard crew; changing the crew
between orders gives the new one a recap of the chat.

## Factory

The factory and the Tickets page carry an **Experimental** badge, in the sidebar's section switch and
in their page heads: they work, but their screens and settings may still change.

The factory turns tickets into draft pull requests with nobody typing. The engine runs in the
background service, so it keeps working with the window closed; Factory in the sidebar shows the
floor: one lane per station, then Waiting on you and Shipped, with a card per job. The lanes are
always there: on a clear floor every lane stays open and Intake offers **Add tickets** (or **Set up
a factory** before there is one); once there's work, empty lanes shrink to strips. Each station's
lane has a gear that opens Factory settings on that station. **Add tickets** in the header is the
one way in: pick them from the tracker (the Tickets page, opened on where that factory reads),
paste ids or links, or write a ticket's text. The header's buttons say what they do: Pause, the
sandbox, Settings, Pull requests. Open a card for its plan, reports and each station's run, and
approve or send back from there. A daily token budget (the last 24 hours, for the whole floor)
holds every job once it's spent.

**The line.** Each ticket becomes a job that moves down fixed stations, called the same everywhere in
the app: **Intake** (accept, reject or ask; rate the risk; flag UI or security), **Plan**, **Build**
(in its own worktree, then the repo's own checks), **Review** (always a code reviewer, plus UI or
security reviewers when flagged) and **Sign-off**, then **Waiting on you** or **Shipped**. A failed
check or review sends the job back to Build, at most twice; then it waits for you. A high-risk job
(or every job, if you choose) waits for you to approve its plan before anything is built. When the
checks first pass, the branch is pushed and a draft pull request opened with your own `gh` login;
Sign-off marks it ready. Sweatshop never merges. The names are only the app's: the files keep the
engine's ids (`spec` for Plan, `approve` for Sign-off), which Maiker Factory reads too, and the
service's run ids keep their old role words (`planner`, `builder`, `approver`).

**Tickets** come in as ids or links: GitHub issues through `gh`, local files in `.factory/tickets/`,
pasted text, and Linear or Plane tickets read by the agent through your own connection to that
tracker in Claude Code (its MCP server). A ticket the agent can't read waits for you to paste its
text.

**Picking tickets.** The Tickets page browses by tracker, not by repo, and needs no factory. Its
sidebar lists GitHub's issues per repo (factory repos first, then project folders), Linear once its
key is saved (the whole workspace, then every team the key can see; the page's head narrows a team,
or the whole workspace, to one project), Plane's projects in each workspace a factory names, and the
repos whose factory reads ticket files. Quick views cover all open, mine, not on the line, and urgent
and high. The table is always there: with no tracker picked, one it can't read, or nothing open, it
says so where the rows would be. Every ticket goes to a repo, shown at the foot of the page: by default the one whose factory
is linked to that spot (a GitHub repo's own; for Linear the factory set to that team, else one that
reads every team; for Plane the factory on that project), otherwise whichever repo the boss picks.
Ticket files only go to their own repo. A repo with no factory takes tickets into a chat and offers a
factory. With a factory, press + (or X) to add tickets to a batch, worked in the order picked, then
hand the batch in; open one to read it in full, send it straight in (F), or put it in a chat on that
repo as an order to edit and send ("Work on it"). Tickets already on the line show where they are. A
ticket's text is read from where it was listed, and a picked Linear or Plane ticket (or a GitHub issue
from another repo) starts its job with that text already read, so any team's ticket can go to any
factory. A tracker that can't be read says why and takes its key or `gh auth login` right there. A
key is tried before it's saved, and is kept only in this computer's secure store (Credential Manager
on Windows, the Keychain on a Mac, the desktop keyring on Linux); with no secure store it isn't kept
at all. The key is sent only to the tracker it belongs to, never shown again, and never written to a
file or log. Sweatshop only reads: it never changes, comments on or closes a ticket. Plane needs its
address, workspace and project id in a factory's settings before its projects show; a factory can be
narrowed to one Linear team.

**Pull requests.** The Pull requests page lists every GitHub project's pull requests through your
own `gh`, with their checks, review state and size; the factory's own are linked to the job that
opened them. Scope it to all projects, the factory, or one repo; each project's open count shows on
its sidebar row and in its top bar, red when a check fails. A project on another machine lists the
same way, by its `origin`. Sweatshop only lists them: it
never merges, approves, comments or closes.

**What each station may do.** Nobody is watching to approve anything, so each station gets only the
tools its job needs: Intake, Plan, Review and Sign-off read and run read-only git; Build edits its own
worktree and runs only the repo's checks, its setup commands and the commands you allowed; Intake's
ticket reader gets only the read tools of your tracker connection. Claude Code refuses everything
else. Codex stations run read-only, except Build, which writes only its worktree. Each station is
told what it needs in its message, so reviewers never see Build's report. Sweatshop commits Build's
work itself.

**Setting up and changing the line.** A new factory is two steps: the repo, then where its tickets
come from (checked live) and Start. The setup and check commands Sweatshop finds in the repo go in as
they are, and Start waits until it has looked; the step lists them with the other defaults it starts
with. After that, **Factory settings** (Settings on the floor, or Edit on a station) has sections for
the line, the agent, limits, commands and checks, tickets and pull requests, and saves as you go. The
line shows each station as a tile; pick one to choose who works it (Sweatshop's built-in agent,
instructions you write, or one of the repo's agent files in `.claude/agents/`), the areas Intake can
flag, and Review's reviewers, where you can add your own that join when Intake flags their area.
Nobody edits the files by hand.

**Files.** Settings are in `.factory/local.json` (never committed: setup adds the factory's paths to
git's own exclude list) or a team's `.factory/config.json`; the line in `.factory/pipeline.json` and
instructions written in Sweatshop in `.factory/agents/`, both of which a team can commit; and one
folder per job in `.factory/jobs/` with its `job.json` and each station's report. Repos set up for
Maiker Factory still read. Which repos have a factory, the agent that works them, and the floor's pause live in
Sweatshop's data folder (`factory/`). A usage limit pauses the whole floor for 20 minutes; a job that
breaks stops alone until you try it again.

`cargo test live_line -- --ignored` runs the whole line once with the real Claude Code on a small
model, in a throwaway repo.

## Closing the window

Orders run in a background service, not in the window: the same program started with
`--service`, which the window starts when it isn't running. On Windows it runs from its own copy
of the program in the `bin` folder of Sweatshop's data folder, because Windows won't let a running
program's file be replaced, and a service holding it would block a rebuild. Closing the window, the window
crashing, or the window restarting doesn't stop a foreman; reopen Sweatshop and each order
carries on where you left it, with everything it did meanwhile. Bot team rounds and handover
notes are run by the window, so those stop with it.

The service keeps each order's events in the `jobs` folder of Sweatshop's data folder (deleted
after 3 days) and its own notes in `service.log` there. It listens on 127.0.0.1 only and answers
only programs that know the token in its `service-v1.json` file, which only you can read. It quits
by itself after 10 minutes with nothing running and no window open. An update waits until no
order is running, because it has to stop the service to replace the program.

## Other machines

Settings → Machines adds a computer you reach with ssh, or one listed in your `~/.ssh/config`.
If `ssh name` works in a terminal, it works here: Sweatshop uses your own ssh config, keys and
agent, never asks for or keeps a password, and trusts a new host key the first time (a changed
key is still refused). The machine needs `sh`, git, and Claude Code or Codex logged in there.

Pick the machine in the project menu to browse its folders or clone a repo onto it. The foreman,
branches, worktrees and `/scrap` then all run there. Dropped files are copied into the project
folder (pictures go with the order instead), Ctrl+V pastes a screenshot, and the files an order
changed can be downloaded from the reply.

On another machine the foreman runs in the background there, reading its order from a file and
writing its output to one in `~/.sweatshop/jobs` (deleted after 3 days). Sweatshop follows that
output over ssh; when the connection drops (wifi, a VPN, the laptop sleeping) it connects again,
for up to two hours, and carries on from where it was, so the order isn't lost. A machine set to
end a user's programs when they log out (systemd's `KillUserProcesses=yes`) would still stop it.

## Sandboxes

Each new session picks how its foreman is fenced in, from the shield chip above the message box;
Settings → Permissions sets which one new sessions start with. A session keeps its choice once it
begins, and the shield in its header says whether its commands are fenced in, and why not.

- **No sandbox:** commands run on the computer as yours do. Codex still uses its own sandbox,
  which the permission mode sets, unless full access is on.
- **Agent's sandbox:** Claude Code runs its commands in its own sandbox: writes stay in the
  project and the temporary folder, and only GitHub and the package registries are reachable. It
  covers commands, not Claude Code's own file edits, which the permission mode still governs. If
  the sandbox can't start, the order stops instead of running unfenced. macOS, and Linux with
  bubblewrap and socat; not Windows itself.
- **Docker box:** the agent runs in a container that sees only the project folder (and, for a
  worktree, its repository's `.git`) and the agent's own login folder (`~/.claude` or `~/.codex`).
  It can't read the rest of the computer, your ssh keys or your `gh` login, so it can't push; the
  internet stays open. Needs Docker or Podman. Build the box once in Settings → Permissions (about
  1.5 GB, a few minutes; Rebuild updates the agents in it). The container runs as you on Linux and
  macOS, with every capability dropped. On Windows a worktree's git doesn't work inside, and on a
  Mac Claude Code keeps its login in the Keychain, which a container can't read: set
  `CLAUDE_CODE_OAUTH_TOKEN` (from `claude setup-token`) or use Codex there.

The factory picks one for every station with the Sandbox button on its floor. Sessions on another machine
can't use the agent's sandbox or a Docker box yet.

## Run it

Needs Node 24+, pnpm 10, Rust 1.90+, the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/)
for your OS, git, and at least one of Claude Code (`claude`) or Codex (`codex`, with its
`multi_agent` feature, on by default) installed and logged in. On Windows an npm install
(`claude.cmd`, `codex.cmd`) works too.

```sh
pnpm install
pnpm desktop:dev      # run from source
pnpm desktop:build    # installers in src-tauri/target/release/bundle/
```

The first launch is a short setup: it checks that Claude Code or Codex is installed and signed in
(and shows the commands to fix it when neither is), lets you pick a theme, UI size and effects, and
builds your first bot. It ends on the empty floor. After that, short hints show once each, beside
the thing they're about. Settings → General brings both back.

## Releases and updates

The installers are published as this repository's releases, which is also where the app looks
for updates (Settings → Updates: Stable or Nightly).

- **Branches:** work lands on `dev`, the default branch. `main` only moves at a release, so it is
  always the last stable version.
- **Stable:** from `dev`, `scripts/release.sh X.Y.Z` (`--dry-run` says what it would do). It sets
  the version on `dev`, brings `main` up to it, tags `vX.Y.Z` and pushes; the tag starts the Build
  workflow.
- **Nightly:** the Build workflow runs every night at 09:00 UTC and replaces the `nightly`
  pre-release with a build of `dev`, skipping nights when `dev` hasn't changed. Run it by hand
  from the Actions tab, on `dev`.
- Nothing builds on an ordinary push; a full build takes about half an hour.

The workflow checks the code, builds the Windows installer (NSIS) and the Linux AppImage and
`.deb`, signs each update, and publishes them with `latest.json`. It needs two repository
secrets:

| Secret | What it is |
| --- | --- |
| `TAURI_SIGNING_PRIVATE_KEY` | the update signing key; its public half is in `tauri.conf.json` |
| `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` | that key's password |

Keep a backup of the signing key and its password outside GitHub. Without them, installed copies
can't be updated again: they only accept updates signed with that key.

The installers aren't code-signed (that costs money), so Windows shows "Windows protected your
PC" on the first install; **More info → Run anyway** gets past it. Updates install without it.

## Icons

The icons, the logo and the favicon are cut from the brand board in `brand/`; its README says how
to rebuild them.

## Code layout

Code is grouped by feature, not by kind: everything one feature needs (logic, hooks,
components, tests and styles) sits in one folder.

- `src/features/<feature>/`: chat, composer, projects (sidebar, floor state), crew, bots, rage
  (heat, score, fire), achievements, models, settings, onboarding, palette, voice, alerts,
  updates, problems (error cards and the crash screens), factory (the ticket floor), tickets (the
  Tickets page, browsing trackers).
- `src/shared/`: what several features use: types, the calls into the Rust side (`api.ts`),
  saving, formatting, keys, errors (`problems.ts`, `explain.ts`), and small UI pieces in
  `shared/ui/`.
- `src/app/`: the window that puts the features together. `src/styles.css` only lists the
  stylesheets in cascade order; each rule lives beside its feature.
- `src-tauri/src/`: `agents/` (running Claude Code and Codex), `service/` (the background
  service and the window's connection to it), `factory/` (the ticket line: its rules, stations
  and the loop the service runs), `projects/` (folders, git, clones, files),
  `remote/` (ssh and jobs on other machines), and one file each for accounts, bots, share,
  updates, voice, the window's log (`problems.rs`) and input checks.

`brand/` holds the brand board, the logo and icon files cut from it, and how the app icons are made.

A feature imports from `shared/` and, when it must, from another feature's module. Shared UI
never imports a feature. `shared/types.ts` and `shared/storage.ts` are the exception: they
describe and load the saved state of every feature, so they read those features' types and
defaults.

## Errors

- An error the boss must act on goes through `reportError(title, error)` from
  `shared/problems.ts`: a card that stays until dismissed, with a copy button, and a line in the
  log. A repeat counts up on the same card. Passing notes ("Copied") stay on `showToast`.
- An error shown in place (a reply, a menu, a settings panel) uses `ErrorNote` from
  `shared/ui/ErrorNote.tsx`.
- Both put known failures in plain words with a next step (`shared/explain.ts`); the raw text
  stays under Details. Add a rule there when a new failure keeps coming up.
- A bug while drawing shows the crash screen, or for one chat a smaller panel, instead of a
  blank window (`features/problems/CrashGuard.tsx`). Errors nobody caught become cards too.
- The window logs to `window.log` beside the service's `service.log`, in Sweatshop's data
  folder. Settings → Updates → Copy log copies the end of both, with tokens hidden.

## Checks

```sh
pnpm test && pnpm build
(cd src-tauri && cargo test && cargo clippy --all-targets -- -D warnings)
# The ssh scripts, run through a stand-in ssh that runs them here:
(cd src-tauri && PATH="$PWD/../scripts/fake-ssh-dir:$PATH" cargo test live -- --ignored --skip a_real)
```
