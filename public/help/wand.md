---
title: Magic Wand
group: tools
summary: Selects the cells or pixels that match the one you click.
keywords: wand, magic wand, select, match, tolerance, contiguous, grid, cell, pixel
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#the-magic-wand
related: select, bucket, selections
order: 13
---
The **Magic Wand** ([[W]]) selects what matches the cell or pixel you click.

## Options

- **Match**: what a cell must share with the one you click: its **FG**, **BG** and/or character (**Char**).
- **Grid**: **Cell** (the start) matches whole cells. **Pixel** selects half-cell pixels by color, as the fills read them; **Match** is set aside there.
- **Tolerance** (0 to 100): how far a color may be from the one you clicked. Characters match exactly.
- **Contiguous**: on, only what touches the click; off, every match across the canvas.
- [[Shift]]-click adds to the selection, [[Alt]]-click takes away.

## When it doesn't seem to work

- **Delete**, **Set FG** and **Set BG** act on the selected layer alone. If Delete seems to do nothing, what you selected is on another layer: select that layer, or turn **All layers** on.
- Hidden layers are left out of what it selects.
