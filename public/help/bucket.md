---
title: Paint Bucket
group: tools
summary: Fills what you see, in the foreground color.
keywords: bucket, fill, tolerance, contiguous, feather, all layers, cells, colors only, walls
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#other-tools
related: gradient, wand, preview, draw-with, fill-spread
order: 4
---
The **Paint Bucket** ([[G]]) fills what you see in the foreground color. Its options are **Tolerance**, **Contiguous** (off fills every match across the canvas) and **Feather**, which softens the filled edge.

## What it goes by

- Text and lines you've drawn on the selected layer are walls: a fill stops at them and never covers them.
- With **All layers** on (the start) the fill goes by every layer that shows. Off, it goes by the selected layer alone. Either way the fill lands on the selected layer.
- In the ANSI view its **Fill** menu offers **Colors only** (the start) and **Cells**, which fills whole cells. **Match** chooses what a cell must share with the one you click, and **Set** what the fill gives the cells.
- With a selection, the fill stays inside it.

## When it doesn't seem to work

- With a selection, a click outside it fills nothing.
- A fill that takes a while says "Filling…", and a click while it does fills nothing more.
- A foreground color of None leaves nothing to paint.
