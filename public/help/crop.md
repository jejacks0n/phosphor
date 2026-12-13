---
title: Crop
group: tools
summary: Cuts the whole drawing to the selection.
keywords: crop, trim, cut to selection, canvas size, dimensions, grid
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#crop
related: select, cols, layers
order: 19
---
**Crop** is on the Select tool's options row beside **Set FG** and **Set BG**, and in the command list ([[Cmd+K]]). It cuts the drawing to the selection: what's inside moves up and left to the corner, and the grid becomes its size.

## What goes with it

- Every layer's cells and paint, the base's pixels and pinned characters, the shapes and art layers, and every frame of an animation.
- The rulers' guides and zeros: a guide the crop cuts off goes, and a zero on or past the new edge goes back to the corner.
- The SAUCE size becomes the new grid's.
- The picture stays where it was under the art. What it had outside the crop is kept past the edge, so making the grid bigger again shows it.
- Cells and paint outside the selection are gone. Undo brings all of it back, as one step.

A selection with gaps crops to its bounds, the rectangle around it. The selection is dropped afterward.

## When it doesn't seem to work

- With nothing selected the button is off: "Crop: select cells first".
- It's off inside an art layer, or while someone else is drawing inside one.
- Only the host crops in a room, as only the host changes the size. It asks first, since it can't be undone there.
- If an art layer would grow past its limit, Crop is refused and nothing changes.
