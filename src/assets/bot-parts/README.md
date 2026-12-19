The designer's layered bot art (handoff Round 6, `bots/parts/`). Every file is one option on the
same 512 canvas; `manifest.json` lists the options, their labels, slots and stacking order.

The shared gradients and the outline filter live once, in `body/body.svg`; they were taken out of
every other file to keep the app small. `src/lib/botArt.ts` stacks the parts into a portrait.
