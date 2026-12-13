---
title: Carrying and owning a cell
group: animation
summary: Frames store changes from the previous frame, or keep edits on one frame.
keywords: carry, carry forward, own, inherit, new cells, keep on this frame only, trail, clear layer, delete frame, undo
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/animation.md#carrying-and-owning-a-cell
related: animation, frame-kinds, ghost
order: 4
---
Each frame keeps only what changed on it. On a **Blank** frame ([The three kinds of frame](help:frame-kinds)), unchanged cells carry forward from the frame before. Fixing a cell on frame 2 updates every later frame that hasn't touched that cell.

## Owning a cell

When you paint, erase, or type in a cell, that frame owns the whole cell: character, colors, and both halves of paint. Earlier frame fixes stop at any frame that owns the cell. Erasing counts as a change and carries forward too. Editing a cell back to match the previous frame lets it inherit again.

Running {{clear}} **Clear layer** on a Blank frame stops that layer's carry at that frame. Nothing on earlier frames shows there or on later Blank frames. [Undo](help:undo) puts it back.

## New cells

Carrying suits static backgrounds while something moves on top, though moving things leave trails. Under {{more}} **Frame actions**, **New cells** defaults to **Carry forward to later frames**. Switch it to **Keep on this frame only** when you want drawn cells to stay on one frame alone.

Each cell remembers how it was drawn, so switching never alters existing art, and one movie can mix both. The next frame shows a one-frame cell as a [ghost](help:ghost) to trace over, though it won't play or show if the ghost is off. Type or draw it again on the next frame to keep it.

## Deleting frames and undo

Deleting a frame removes its drawn cells, shapes, and keys, while later frames keep their own edits and kind. Undo works across frames: it jumps back to the frame where you made the edit and undoes it there.
