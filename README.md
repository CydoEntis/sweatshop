# Sweatshop

A desktop app for rage prompting. Open a project, yell at its foreman, watch the crew sweat.

- **Each project is a floor** with one **foreman**: a Claude Code or Codex session in that
  folder, running your installed `claude` or `codex` program with your own login. You only
  ever talk to the foreman. Hit **+** to open one: pick a folder (or *No project* to just
  chat), the foreman, and a branch: as it is, a new branch, or an existing one, optionally
  in its own git worktree.
- **The foreman hires the crew.** Helper agents it starts clock in above the message box and
  on the **Floor**: their task, what they're doing right now, their tokens and burn rate, and
  a grade once they finish. Click one to read its whole session: what it said, every tool
  call, diffs and command output. Nobody can force a foreman to hire; `/swarm` asks, and the
  app says so when the foreman did it alone.
- **Model and reasoning** are picked per floor from the chip in the message box. Pictures can
  be attached to an order.

## Rage

You don't pick how angry you are: you earn it. Caps, `!!!`, "NOWWWW" and typing fast heat the
floor while you type, and sending adds more. The heat sets the level:

| Level | Heat | What Sweatshop adds to your order |
| --- | --- | --- |
| Calm | 0–24 | nothing |
| Stern | 25–49 | one plain instruction: ask at most one question, then decide |
| Livid | 50–74 | two shouted lines |
| UNHINGED | 75–100 | four shouted lines |

Your own words are never changed, so file names and code survive. The screen follows the
level: the top bar thickens and reddens, the message box glows and shakes, a burner grows into
flames and embers. Hitting 100 is the boiling point. Every order earns itemised points, angry
orders right after a reply build a streak multiplier, and ranks run from "Mildly peeved" to
"Final boss". All motion switches off under the system's reduced-motion setting.

## Skills

Type `/` in the message box.

| Skill | What it does |
| --- | --- |
| `/swarm N`, `/maxswarm` | the next order asks the foreman to hire N (or 16) helpers |
| `/megacook`, `/cook`, `/overtime` | the next order says: maximum effort; no questions; replace failed helpers |
| `/shutup` (Esc) | stops the foreman and the whole crew at once |
| `/report` | every helper shows what it's on, for five seconds |
| `/review` | promotes the cheapest finished helper, pink-slips the failed ones |
| `/warning` | if the next shift has a failure, the foreman is fired automatically |
| `/departments` | tags helpers by team, guessed from their tasks |
| `/scrap` | puts every file back as it was before your last order (git projects only) |
| `/cleanhouse` | pink-slips the crew and fires the foreman |

Firing the foreman (the **Fire** chip, or `/cleanhouse`) asks them for a handover note first;
the next foreman gets it with your next order.

Inspired by the rage-prompting trend. Not affiliated with any streamer, OpenAI or Anthropic.

Codex is driven through `codex app-server`, the only Codex interface that reports the
helpers a foreman starts; it is marked experimental by OpenAI and may change between Codex
releases.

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

## Checks

```sh
pnpm test && pnpm build
(cd src-tauri && cargo test && cargo clippy --all-targets -- -D warnings)
```
