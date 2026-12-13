---
title: Magic Wand
group: tools
summary: Selects cells or pixels that match the one you click.
keywords: wand, magic wand, select, match, tolerance, contiguous, grid, cell, pixel
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#the-magic-wand
related: select, bucket, selections
order: 13
---
The {{wand}} **Magic Wand** ([[W]]) selects everything matching the cell or pixel you click.

## Options

**Match** picks what a cell must share with your click: **FG**, **BG**, or **Char**. **Grid** picks **Cell** (the default) to match whole cells. Pick **Pixel** to match half-cell pixels by color as [fills](help:bucket) do (**Match** hides in Pixel mode).

**Tolerance** (0 to 100) sets how close a color must be to match. Characters match only when identical. Turn **Contiguous** on to pick only touching matches, or turn it off to pick all matches across the canvas. [[Shift]]-click adds to your [selection](help:selections), and [[Alt]]-click takes away.

## When it doesn't seem to work

**Delete**, **Set FG**, and **Set BG** act on the selected [layer](help:layers) alone. If Delete does nothing, pick the layer holding that art or turn on **All layers**. [Hidden layers](help:layer-actions) are skipped when selecting.
