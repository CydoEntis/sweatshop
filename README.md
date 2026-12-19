# Sweatshop

A desktop app for rage prompting. Open a project, yell at its foreman, watch the crew sweat.

- **Each project is a floor** with one **foreman**: a Claude Code or Codex session in that
  folder, running your installed `claude` or `codex` program with your own login. You only
  ever talk to the foreman.
- **The foreman hires the crew.** Helper agents it starts show up in the crew panel as
  employees: what they were hired for, what they're doing right now, and their report when
  they finish. SWARM orders the foreman to hire N of them and split the job.
- **Shut up** stops the foreman and the whole crew. Finished employees can be made employee
  of the month or handed a pink slip. **Fire & replace** has the foreman write a handover
  note that the next foreman reads before your next order.

You don't pick how angry you are: you earn it. Caps Lock, typing speed, `!!!` and "NOWWWW"
heat the floor while you type, and sending adds more. The heat decides the rage level:

| Level | Heat | What it adds to your prompt | Send |
| --- | --- | --- | --- |
| Calm | 0–24 | nothing | Ask nicely |
| Stern | 25–49 | one plain instruction: ask at most one question, then decide | Tell |
| Livid | 50–74 | two shouted lines | YELL |
| UNHINGED | 75–100 | three bigger shouted lines | SCREAM |

Your own words are never changed, so file names and code survive. The screen follows the
level: a top bar that thickens and reddens, a ticker of shouted lines, embers, then flames,
a level-up callout, and a nudge, shake or quake when you send. Hitting 100 blows the boiling
point. Every order earns an itemised **rage score**, with combos for firing off orders right
after a reply and ranks from "Mildly peeved" up. All motion switches off under the system's
reduced-motion setting.

Inspired by the rage-prompting trend. Not affiliated with any streamer, OpenAI or Anthropic.

Codex is driven through `codex app-server`, the only Codex interface that reports the
helpers a foreman starts; it is marked experimental by OpenAI and may change between Codex
releases.

## Run it

Needs Node 24+, pnpm 10, Rust 1.90+, the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/)
for your OS, and at least one of Claude Code (`claude`) or Codex (`codex`, with its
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
