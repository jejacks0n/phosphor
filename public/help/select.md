---
title: Select
group: tools
summary: Selects a rectangle of whole cells to move, copy, recolor or crop.
keywords: select, selection, rectangle, move, copy, cut, paste, delete, crop, resize, all layers, set fg, set bg
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#the-select-tool
related: wand, layers, selections, new-from-clipboard
order: 12
---
**Select** ([[M]]) selects a rectangle of whole cells. With nothing selected, a click selects the one cell under it. With a selection, a click outside it drops it.

## Adding and taking away

- [[Shift]] adds a rectangle to the selection.
- [[Alt]] ([[Option]] on a Mac) takes one away.
- [[Shift]] and [[Alt]] together keep only where the two overlap.

## What a selection acts on

Copy, Cut, **Delete**, moving, **Stamp**, flipping, rotating, **Set FG** and **Set BG** act on the selected layer alone. Turn on **All layers** (off to start) and they act on every drawing layer that shows, the base among them. Dragging inside the selection moves it; the whole move is one undo step, and it's set down when you deselect.

## When it doesn't seem to work

- If Delete seems to do nothing, what you selected is on another layer: select that layer, or turn **All layers** on.
- Shapes are VECTOR's: Cut, Delete and moves leave them where they are.
- You can't change a hidden layer.
