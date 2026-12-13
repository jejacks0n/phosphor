---
title: Select
group: tools
summary: Selects a rectangle of whole cells to move, copy, recolor, or crop.
keywords: select, selection, rectangle, move, copy, cut, paste, delete, crop, resize, all layers, set fg, set bg
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#the-select-tool
related: wand, layers, selections, new-from-clipboard
order: 12
---
{{select}} **Select** ([[M]]) drags a rectangle of whole cells. With nothing picked, a click selects one cell. With a [selection](help:selections), clicking outside it drops it.

## Adding and taking away

Hold [[Shift]] while dragging to add a box. Hold [[Alt]] ([[Option]] on a Mac) to take away. Hold both [[Shift]] and [[Alt]] to keep only where the boxes overlap.

## What a selection acts on

{{copy}} Copy, {{cut}} Cut, {{trash}} **Delete**, moving, and {{stamp}} **Stamp** work on the selected [layer](help:layers) alone. So do {{flip-h}} **Flip horizontal**, {{flip-v}} **Flip vertical**, {{rotate}} **Rotate 90°**, **Set FG**, **Set BG**, and [Crop](help:crop). Turn on **All layers** (off by default) to act on every visible layer, including the [base](help:base-layer).

Drag inside the selection to move it. The move becomes one [undo](help:undo) step when you deselect.

## When it doesn't seem to work

- If **Delete** does nothing, what you picked sits on another layer. Pick that layer or turn on **All layers**.
- Shapes belong to [VECTOR](help:vector), so Cut, Delete, and moves leave them alone.
- You can't change a [hidden layer](help:layer-actions).
