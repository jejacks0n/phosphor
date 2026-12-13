---
title: Carrying and owning a cell
group: animation
summary: A frame keeps only what changed on it; the rest carries from the frame before. New cells can keep a cell on its own frame.
keywords: carry, carry forward, own, inherit, new cells, keep on this frame only, trail, clear layer, delete frame, undo
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/animation.md#carrying-and-owning-a-cell
related: animation, frame-kinds, ghost
order: 4
---
A frame keeps only what changed on it. On a **Blank** frame everything else carries from the frame before, so fixing a cell on frame 2 fixes it on every later frame that hasn't changed that cell itself.

## Owning a cell

Paint, erase or type in a cell on a frame and that frame owns all of it: its character, its colors and both halves' paint. A fix on an earlier frame stops at a frame that owns the cell. Erasing is a change too, and carries forward. Edit a cell back to exactly what the frame before shows and it's inherited again.

**Clear layer** on a Blank frame stops the picked layer's carry there: nothing that layer has on earlier frames shows on that frame or the Blank frames after it. Undo puts it back.

## New cells

Carrying suits a picture that stays put while something changes over it. For things that move it leaves a trail. **Frame actions** has a **New cells** setting:

- **Carry forward to later frames** (the default): cells you draw carry on.
- **Keep on this frame only**: cells you draw show on their frame only.

Each cell keeps the way it was drawn, so switching never changes what's already drawn, and one movie can have both. The frame after a staying cell shows it as a [ghost](help:ghost) to draw by, but it isn't that frame's: it doesn't play, and with the ghost off it doesn't show. Type it again on the next frame to keep it.

## Deleting and undo

Deleting a frame takes what's drawn on it, cells and shapes, and its keys. The frames after it keep their own changes and kind. Undo works across frames: it goes back to the frame the edit was made on and undoes it there.
