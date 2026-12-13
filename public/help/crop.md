---
title: Crop
group: tools
summary: Cuts the whole drawing to the selection.
keywords: crop, trim, cut to selection, canvas size, dimensions, grid
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#crop
related: select, cols, layers
order: 19
---
**Crop** sits on the [Select](help:select) row beside **Set FG** and **Set BG**, and in the [command list](help:command-list) ([[Cmd+K]]). It cuts the drawing to your [selection](help:selections). What is inside moves to the top-left corner, and the grid resizes to match.

## What goes with it

Crop keeps every layer's cells and paint, the [base's](help:base-layer) pixels and pinned characters, shapes, [art layers](help:art-layers), and every [animation](help:animation) frame. The [SAUCE](help:sauce) size updates to fit the new grid.

[Guides](help:rulers-guides) cut off by the crop go away, and a zero past the new edge resets to the corner. The base picture stays lined up under the art. Parts outside the crop stay past the edge if you grow [Dimensions](help:cols) later. Cells and paint outside the box are gone, and [Undo](help:undo) brings all of it back in one step.

A selection with gaps crops to its outer box, then drops the selection.

## When it doesn't seem to work

- With nothing selected, the button is off and reads "Crop: select cells first".
- Crop is off inside an art layer, or while someone else is inside one.
- In a [shared room](help:drawing-together), only the host can crop. It asks first since it can't be undone there.
- If an art layer would grow past its limit, Crop stops and changes nothing.
