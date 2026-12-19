# Sweatshop

A desktop app for rage prompting. Hire workers, yell at them, swarm them, fire them.

- **Claude Code workers** clock into a project folder and run your installed `claude`
  program with your own login. SWARM tells Claude Code to split the job across N subagents.
- **ChatGPT workers** chat through the OpenAI API with your API key. SWARM sends the prompt
  as N separate requests; promote the best answer and the rest are fired.

The rage dial (CALM, STERN, LIVID, UNHINGED) wraps your prompt in increasingly loud orders.
Your own words are never changed, so file names and code survive; from STERN up it also adds
the part of a rage prompt that actually helps: ask at most one question, then decide and do it.

How you type counts too. Caps Lock, speed, `!!!` and "NOWWWW" make the composer jolt under
your keys, earn a **rage score** (with combos for firing off orders right after a reply, and
ranks from "Mildly peeved" up), and push the **pressure gauge** from Cool to Boiling: embers,
then flames, then a boiling-point blowout that vents steam. "Auto dial" turns the dial up for
you when it detects anger. All motion switches off under the system's reduced-motion setting.

Inspired by the rage-prompting trend. Not affiliated with any streamer, OpenAI or Anthropic.

## Run it

Needs Node 24+, pnpm 10, Rust 1.90+, the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/)
for your OS, and Claude Code installed and logged in (`claude`).

```sh
pnpm install
pnpm desktop:dev      # run from source
pnpm desktop:build    # installers in src-tauri/target/release/bundle/
```

ChatGPT needs an OpenAI API key: set `OPENAI_API_KEY`, or paste it in Settings. A pasted key
is saved in the app's config folder, readable only by you, and is never sent to the window.

## Checks

```sh
pnpm test && pnpm build
(cd src-tauri && cargo test && cargo clippy --all-targets -- -D warnings)
```
