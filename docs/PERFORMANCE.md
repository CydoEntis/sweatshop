# Performance

How Sweatshop's frontend is measured, what was measured, and what was left alone on purpose.

All numbers come from headless Chromium on a loaded Linux box with software raster. They compare
before and after on the same machine, run interleaved. Absolute figures are noisy (about 3 to 30%
between runs), and WebKitGTK paint cost is not covered. See "Only in the real app" at the end.

## Re-running the harness

The harness runs the real UI from a production Vite build, with a fake Tauri backend
(`scripts/perf/mock-tauri.js`, fixtures in `scripts/perf/fixtures.mjs`). `agent_run` keeps its
Channel, so scripted `WorkEvent`s go through the real streaming path.

```sh
pnpm exec vite build --outDir /tmp/sweatshop-dist --emptyOutDir
node scripts/perf/serve.mjs /tmp/sweatshop-dist 4180 &
BASE_URL=http://localhost:4180 OUT=/tmp/run.json node scripts/perf/prof.mjs stream 15
```

Needs Playwright (the mise global install is looked up) and a cached Chromium. Scenarios:

| Scenario | What it does |
|---|---|
| `idle` | the app at rest |
| `chat300` | switches back and forth to a 300-message chat, six times: click-to-paint and long tasks |
| `stream` / `stream-big` | 8 employees, about 110 events a second, 12-character text deltas. `TICK=4` makes it about 250 events a second |
| `bigstream` | the same stream with 12 projects of 400 messages (about 8 MB floor): save cost |
| `typing`, `tickets500`, `factory100` | typing in a long chat, 500 tickets, 100 factory jobs |
| `scrolltest` | scroll pinning, "Back to the latest", loading older messages, reopening a chat. Prints state, asserts nothing |
| `theme` | the cost of a whole-palette change |

It reports commits per second (React DevTools hook), script, task, layout and style ms per second
(`Performance.getMetrics`), long tasks, DOM nodes, heap, and the size and time of every
`JSON.stringify` over 50 KB, including the IPC argument of each save. `PROFILE=file.cpuprofile`
records a CPU profile. `node scripts/perf/savebench.mjs` times stringify and parse at 0.5, 3.6 and 14.5 MB.

## What was measured

| Area | Before | After | Change |
|---|---|---|---|
| Opening a 300-message chat (click to second paint, median of 18) | 243 ms | 102 ms | `Chat` draws the newest 60 messages and loads 40 more as you scroll within 1200 px of the top |
| Long tasks while switching (18 switches) | 18, median 143 ms | 1 (75 ms) | |
| DOM nodes, 300-message chat | 16.8k | 3.6k | |
| Streaming at 250 events/s (mean of 3, 15 s) | 476 script ms/s, 954 task ms/s, 3 long tasks | 345 script ms/s, 787 task ms/s, 0 long tasks | streamed words redraw once a frame |
| Streaming at 62 events/s | 237 script ms/s | 251 script ms/s | no change; the stream already runs at frame rate |
| Saving a 7.8 MB floor while streaming (12 s) | 277 ms stringify + IPC encoding, 55 MB sent | 70 ms, 12 MB sent | only the changed project is written |
| Whole-palette theme change (3.6k nodes) | script 0.2 ms, style recalc 10 to 28 ms, 2 frames to paint | not changed | under the 50 ms bar |
| Sorting, filtering and grouping 500 tickets | 1.8 ms per render | not changed | once a second at most |

## What shipped

- **Chat window** (`src/features/chat/Chat.tsx`). Older messages are not in the DOM until you scroll
  toward them. The content already on screen is shifted by exactly the height added, so nothing
  moves (checked to 1 px). Opening a chat, "Back to the latest" and following a stream still land
  on the bottom. A chat reopened starts on its newest 60 again. There is no find-in-chat, so
  nothing searches the DOM for older text.
- **Frame-batched words** (`src/features/projects/floorStore.ts`). The floor ref is updated by the
  reducer as each action lands, so `latest()` and `floorRef` readers are never behind. Only a
  `text` event waits for the next frame (or 50 ms, if the window is hidden and frames stop).
  Any other event, such as a tool, a stop or done, shows at once with the words before it.
  `floorStore.test.ts` replays 2000 mixed events through the store with random frames and asserts
  the same final floor as a straight reduce.
- **Project saves** (`src/shared/storage.ts`). The floor's own save keeps its format. While nothing
  but chat content changes, only the changed projects are written, each to
  `sweatshop.floor.v3.p.<id>`. The floor save carries a `saveToken`, and a project save is read
  back only if it has that token, so one from before the last whole write never overrides it. The
  whole floor is written again when a project is added or removed, the open one changes, an id is
  not file-safe, a write failed, and when the window closes. Old saves load unchanged, and an old
  version reading new saves sees the floor as of the last whole write. Orphaned project files of
  removed projects stay on disk, a few hundred KB at most; "Start over" clears them.

## What was rejected

- **`content-visibility: auto` on messages.** WebKitGTK has no scroll anchoring, so rows changing from
  an estimated to a real height would move what you are reading. The windowing above does the
  same job with explicit compensation.
- **Per-project save files as the only format.** It would strand older versions on stale data and
  need a migration. The token scheme above gets the same saving with the old file still whole.
- **Skipping `setView` when the factory poll is unchanged, and throttling `factory.seen`.** Measured
  with 100 jobs: commits per second stayed 1.5 (the clock tick dominates), script time did not
  move beyond noise, and comparing the polled floors as text cost 0.1 to 0.8 ms per poll. Not kept.
- **Memoising ticket grouping.** 1.8 ms per render for 500 tickets.
- **`edge-burn`, `rage-throb`, `mythic-glow`, `pulse` to opacity or transform.** `brightness()` on
  the vignette cannot be reproduced by opacity, so it would not look the same. Linux already turns
  `edge-burn` off (`src/app/linux.css`). The shadow animations are on small elements. No
  difference in task time in Chromium with `.burning` on.
- **Theme switching.** Under the 50 ms bar, so left alone.

## Only in the real app

- WebKitGTK, WebView2 and WKWebView paint and compositing: the full-window `edge-burn` filter on
  macOS and Windows, the shadow animations, and how long the 3.6k-node chat takes to paint.
- Real IPC cost of a save: the harness times `JSON.stringify` of the arguments, not Tauri's
  transport or the Rust write. The first whole save of a session still stringifies everything
  once (about 20 ms at 8 MB).
- Real event rates from the Claude and Codex agents. Frame batching only helps above about 60 text
  events a second.
- Scroll feel of the chat window with a trackpad and kinetic scrolling.
