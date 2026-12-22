<p align="center"><img src="docs/img/logo.png" alt="Sweatshop" width="420"></p>

<p align="center"><b>A desktop app for rage prompting your coding agents.</b><br>
Open a project, yell at its foreman, watch the crew sweat.</p>

<p align="center">
  <a href="https://github.com/CydoEntis/sweatshop/releases/latest"><b>Download</b></a> ·
  <a href="#install">Install</a> ·
  <a href="#what-it-does">What it does</a> ·
  <a href="#privacy-and-safety">Privacy and safety</a> ·
  <a href="#troubleshooting">Troubleshooting</a>
</p>



https://github.com/user-attachments/assets/6cdc3590-1276-4c12-ab5e-41860db2c586


Sweatshop runs **Claude Code** and **Codex**, the coding agents you already have, and turns
working with them into a game. Every project is a floor with a foreman. You give orders. The angrier you
type, the hotter the floor gets: flames, screen shake, points, streaks, ranks and 85 achievements.
Your words reach the agent unchanged. Sweatshop only adds a line or two telling it to stop asking
questions and get moving.

It's also a real tool. It runs many agents side by side, and it keeps them working with the window
closed. It runs agents on your other computers over ssh, and it can fence them in a sandbox. Its
factory turns tickets into draft pull requests while you're away.

---

## Install

Download the file for your computer from
[the latest release](https://github.com/CydoEntis/sweatshop/releases/latest):

| System | File | How |
| --- | --- | --- |
| Windows 10 and 11 (64-bit) | `Sweatshop_<version>_x64-setup.exe` | Run it. |
| Linux, any distribution (Arch, Omarchy, Fedora, …) | `Sweatshop_<version>_amd64.AppImage` | `chmod +x` it, then run it. |
| Debian, Ubuntu and friends | `Sweatshop_<version>_amd64.deb` | `sudo apt install ./Sweatshop_<version>_amd64.deb` |

There's no macOS build yet.

**Linux notes.**
- The AppImage needs FUSE 2. On Arch and Omarchy that's `sudo pacman -S fuse2`; on Ubuntu 24.04 it's
  `sudo apt install libfuse2t64`.
- If the window opens blank (it can happen on Wayland, Hyprland and NVIDIA), start it with
  `WEBKIT_DISABLE_DMABUF_RENDERER=1 ./Sweatshop_<version>_amd64.AppImage`.

**"Windows protected your PC."** Windows shows this the first time because the installer isn't
signed with a paid certificate. Click **More info**, then **Run anyway**. The app's own updates
are signed, and each one is checked before it installs.

### What you need

- **[Claude Code](https://docs.anthropic.com/en/docs/claude-code) or
  [Codex](https://github.com/openai/codex)**, installed and logged in. Sweatshop runs your own
  `claude` or `codex` program with your own login and plan; it has no account or API key of its
  own.
- **git**, for projects, branches and worktrees.
- Optional:
  - **[GitHub CLI](https://cli.github.com/) (`gh`)**, logged in, for the factory's pull requests
    and for listing issues and pull requests.
  - **Docker or Podman**, for Docker sandboxes.
  - **ssh**, for projects on other computers.

The first launch walks you through it. It checks that an agent is installed and signed in (and
shows the command to fix it if not), lets you pick a theme, UI size and effects, and helps you build
your first bot.

### Updates

Sweatshop checks for updates itself. Settings → Updates picks the channel:

- **Stable:** [the latest release](https://github.com/CydoEntis/sweatshop/releases/latest).
- **Nightly:** the
  [`nightly`](https://github.com/CydoEntis/sweatshop/releases/tag/nightly) pre-release,
  rebuilt each night when something changed. Newer and less tested.

An update waits until no order is running, because it restarts the background service.

---

## What it does

### Rage

You don't pick how angry you are; you earn it. With Caps Lock off, an order is just an order. Turn
Caps Lock on and the box goes red. `!!!`, "NOWWWW" and fast typing heat the floor as you type, and
sending adds more:

| Level | Heat | What Sweatshop adds to your order |
| --- | --- | --- |
| Calm | 0–24 | nothing |
| Stern | 25–49 | ask at most one question, then decide |
| Livid | 50–74 | two shouted lines |
| UNHINGED | 75–100 | four shouted lines |

The screen follows: the top line reddens, the box glows and shakes, and a burner grows into flames.
Hit 100 and the floor boils over. Every order earns itemised points, and angry orders right after a
reply build a streak multiplier. Ranks run from *Mildly peeved* to *Final boss*.

**Effects levels.** Pick how loud it looks from the title bar or Settings: **Off** (base colours
only), **Low**, **Medium** (gentle flames), **High** (everything, the default) or **Extreme** (taller
flames, more embers, longer shakes and a burning window edge). Rage scores the same at every level.
Everything that moves switches off under your system's reduced-motion setting.

**Voice orders.** Press the mic button (Ctrl+Shift+M) and talk. Your speech is written down **on
your own computer** by Whisper. The model, about 80 MB, is downloaded once from Hugging Face, and
nothing you say is sent anywhere. Yelling heats the floor like Caps Lock does.

### Foremen and their crew

- **Each project is a floor** with one **foreman**: a Claude Code or Codex session in that folder.
  You only ever talk to the foreman.
- **The foreman hires employees.** Each one clocks in above the message box with its task, what it's
  doing right now, its tokens and burn rate, and a grade when it's done. Click one to read its
  whole session: every tool call, diff and command.
- **Pick the agent, model and reasoning** per project. Switching agents mid-chat hands the new one
  a recap.
- **Fire** a foreman who's wasting your time. The next one gets handover notes. **Shut up** stops
  the whole crew mid-shift.
- **Branches and worktrees.** Start on the branch you're on, a new branch, or an existing one, each
  optionally in its own git worktree.
- **Skills and slash commands.** Type `/` for the agent's own skills and commands. `/btw` asks a
  side question without disturbing the foreman's session.
- **Queue orders** while the foreman works, edit them, or send one right away.
- **Questions** from the agent show up as a picker you can answer with the keyboard.
- **The sidebar** files every session under *Needs you*, *Working* or *Idle*. Ctrl+K opens the
  command palette. Notifications tell you when a session needs you and you're looking elsewhere.

### Bots

![The Break Room](docs/img/bots.png)

Bots are saved characters, each with a look, a personality, an agent and a record of orders done,
tokens burned and times fired. Eight starter bots come with Sweatshop, and you can build your own.
**Chat** with one and it remembers you between chats, using its own notes file in its own folder,
away from your projects.

Put a **bot team** on a project instead of the standard crew. A PM bot takes your orders and hands
tasks to up to four bots, which work at the same time. Then the PM reports back. Fire the ones who
let you down; rehire them if you're feeling generous.

### The factory

![The factory floor](docs/img/factory.png)

*Experimental: it works, but its screens and settings may still change.*

The factory turns tickets into **draft pull requests** with nobody typing. Add tickets and it
works through them in the background, even with the window closed. Each ticket goes down the line:

**Intake → Plan → Build → Review → Sign-off**, then **Waiting on you** if it needs you, or **Shipped**

- **Intake** reads the ticket, accepts or turns it down, and rates its risk.
- **Plan** writes how it'll be done. A high-risk plan waits for your OK before anything is built.
- **Build** works in its own copy of the repo, runs your checks, then opens a draft pull request
  with your own `gh` login.
- **Review** always has a code reviewer, plus UI or security reviewers when Intake flags them. A
  failed check or review sends the job back to Build, at most twice; then it waits for you.
- **Sign-off** looks once more and marks the pull request ready. You merge: **Sweatshop never
  merges.**

The floor always shows the line, with who works each station: Sweatshop's built-in agent, your own
instructions, or an agent file from the repo's `.claude/agents/`. Press **Edit** on a station to
change it. **Add tickets** picks them from your tracker, takes pasted ids or links, or a ticket
you write. Setting a factory up is two steps: the repo, then where its tickets come from; the
setup and check commands it finds in the repo go in for you. Everything else (the line, the agent,
limits, commands, tickets, pull requests and a daily token budget) is in **Settings** on the
floor, and you never have to edit files by hand.

- **Tickets** come from GitHub issues, Linear, Plane, files in `.factory/tickets/`, or pasted text.
  Linear and Plane keys (Settings → Machines & accounts) are kept in your system's secure store (Credential Manager, the Keychain, or
  the desktop keyring), never in a file. Sweatshop only reads tickets; it never changes them.
- Each station gets only the tools its job needs, because nobody is watching to approve anything.

### Tickets

![The Tickets page](docs/img/tickets.png)

*Experimental, like the factory.*

The **Tickets** page browses your trackers, with labels, status, priority and who has each ticket.
The sidebar lists them tracker by tracker: **GitHub** issues by repo, **Linear**'s whole workspace
and each of its teams (pick a project in the page's head to narrow a team down), **Plane**'s
projects in the workspaces your factories use, and ticket files. No factory needed. Tickets go to
the repo shown at the foot of the page: the one whose factory is set to that team or project, or
any repo you pick, so a ticket from any Linear team can go to any factory. With a factory there,
search and filter them, press **+** (or X) to add tickets to a batch in the order you want them
worked, then hand the batch in. Open a ticket to read it in full, send it straight in (F), or put
it in a chat on that repo as an order to edit and send. Tickets already on the line show where they
are.

### Pull requests

![The Pull requests page](docs/img/pulls.png)

The **Pull requests** page lists every project's pull requests through your own `gh`: checks, review
state, size, and the factory job that opened each one. Look at all projects, just the factory's, or
one repo, and filter to the ones that need review, fail their checks, or are drafts. Each project
shows its open count in the sidebar and its top bar, red when a check fails. It's read-only:
Sweatshop never merges, approves or comments.

### Achievements and the friends board

![Achievements](docs/img/achievements.png)

85 achievements in bronze, silver, gold, legendary and mythic. Some take one good rant; the mythic
ones take months, or one perfect run. Share one as a picture, or post it to X, Bluesky or Reddit.

The **friends board** ranks you against your friends with no server and no account. Copy your
`SWEAT-` code and send it to them; paste theirs in to add them to your board. Your **report card**,
a picture of your rank, score and hardest achievements, is ready to post. Nobody checks the codes,
so keep it friendly.

### Sandboxes

![Picking a sandbox for a new session](docs/img/sandbox.png)

Every new session picks how its agent is fenced in, from the shield above the message box:

| Sandbox | What it does | Where |
| --- | --- | --- |
| **No sandbox** | Commands run like yours do. Codex still uses its own sandbox unless you give it full access. | Everywhere |
| **Agent's sandbox** | Claude Code fences in its commands: writes stay in the project, and only GitHub and package registries are reachable. | macOS; Linux with `bubblewrap` and `socat` |
| **Docker box** | The agent runs in a container that sees only the project and its own login. It can't read the rest of your computer, your ssh keys or your `gh` login. The internet stays open. | Docker or Podman, on this computer |

Build the Docker box once in Settings → Permissions. It takes a few minutes and about 1.5 GB.
**Rebuild** brings the agents inside up to date. The factory picks its own sandbox from the
Sandbox button on its floor.

### Other computers

Settings → Machines adds a computer you reach with ssh. If `ssh name` works in your terminal, it
works here: Sweatshop uses your own ssh config, keys and agent, and never asks for or stores a
password. The foreman runs over there. If the connection drops (wifi, VPN, a sleeping laptop),
Sweatshop reconnects and carries on, so the order isn't lost.

### Close the window, keep working

Orders run in a background service, not in the window. Close Sweatshop, or let it crash, and the
foremen keep going. Open it again and every order is where you left it. The service quits by
itself after 10 minutes with nothing to do.

Restarting the computer does stop a running order. Its chat is kept, and the cut-off reply has a
**Carry on** button that tells the foreman to pick up where it left off, in the same conversation.

---

## Privacy and safety

- **No account, no server, no tracking.** Sweatshop has no analytics or telemetry and no server
  of its own.
- **What goes online:**
  - your agents talk to their own providers, as they always do;
  - Sweatshop checks GitHub for updates;
  - it downloads the speech model once from Hugging Face;
  - it talks to Linear or Plane, only if you add a key, and only with that key.
- **Your data stays on your computer:** chats, settings, score, achievements and bots are in
  Sweatshop's data folder:
  - Windows: `%APPDATA%\dev.sweatshop.app`
  - Linux: `~/.local/share/dev.sweatshop.app`
  - macOS: `~/Library/Application Support/dev.sweatshop.app`
- **The background service** listens only on your own computer (127.0.0.1) and answers only
  programs that hold the token in its settings file, which only you can read.
- **"Skip all permission checks" is dangerous.** The agent can run any command and change any
  file without asking. Sweatshop marks it in red. If you use it, use a Docker box with it.
- **Ticket text is untrusted.** Anyone who can write a ticket can try to talk the factory's agents
  into something. The factory limits each station's tools for this reason, but read the pull
  requests it opens before you merge them.

---

## Troubleshooting

| Problem | Fix |
| --- | --- |
| "Couldn't find `claude`" (or `codex`) | Install it, log in once in a terminal, then restart Sweatshop. On Windows an npm install (`claude.cmd`) works. |
| Windows won't run the installer | **More info**, then **Run anyway** (see [Install](#install)). |
| Agent's sandbox unavailable on Linux | `sudo apt install bubblewrap socat` (or your distribution's equivalent). |
| Docker box says Docker isn't running | Start Docker Desktop (or the Docker service), then the ↻ button in Settings → Permissions. |
| Docker box: Claude Code isn't logged in on a Mac | Claude Code keeps its Mac login in the Keychain, which a container can't read. Run `claude setup-token` and set `CLAUDE_CODE_OAUTH_TOKEN`, or use Codex. |
| The factory can't open pull requests | Install the GitHub CLI and run `gh auth login`. |
| The AppImage won't start | Install FUSE 2: `sudo pacman -S fuse2` (Arch, Omarchy) or `sudo apt install libfuse2t64` (Ubuntu 24.04). |
| The window is blank on Linux | Start it with `WEBKIT_DISABLE_DMABUF_RENDERER=1` in front (see [Install](#install)). |
| A machine won't connect | Make sure `ssh name` works in a terminal first, without a password prompt. |

**Build it yourself:** [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) covers running it from source, the
code layout and the checks.

**License:** [MIT](LICENSE). The Sweatshop name and the art in `brand/` aren't covered: forks need
their own.

**Found a bug?** Settings → Updates → **Copy the log** copies what went wrong lately, with tokens
hidden. Paste it into a [new issue](https://github.com/CydoEntis/sweatshop/issues/new)
with what you were doing.

---

<sub>Sweatshop is an independent project, not affiliated with or endorsed by Anthropic or OpenAI.
Claude Code is Anthropic's; Codex is OpenAI's.</sub>
