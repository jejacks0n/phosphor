---
title: The right-click menu and picking shapes
group: vector
summary: Every shape command in one menu, stepping through stacked shapes, and fine nudges.
keywords: right-click, context menu, overlapping, stacked, click again, nudge, alt, arrow, vector select
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/vector.md#the-right-click-menu
related: vselect, shape-actions, vector-groups
order: 9
---
## The right-click menu

Right-click on [VECTOR](help:vector) to see commands for your selection: **Group**, **Ungroup**, **Make clip**, **Release clip**, **Step into group**, **Step out**, **Duplicate**, **To front**, **To back**, **Delete**, **Join**, **Add**, and **Subtract**, with their keys. The full list always shows; unavailable items dim with a tooltip saying why.

Right-clicking an unselected shape selects it first, while right-clicking empty space or an existing selection keeps your selection. Use **Up** and **Down** arrows to move through the menu, [[Enter]] to run an item, and [[Escape]] or [[Tab]] to close it. While it's open, keys don't reach shapes.

On a Mac, [[Ctrl]]-click opens the menu too. Touch screens have no long press for it. Right-clicking does nothing while drawing with [Pen](help:pen) or dragging.

## Stepping through stacked shapes

Where shapes overlap, click the same spot again to pick the shape beneath, repeating down to the bottom and wrapping back to the top. Dragging then moves that picked shape, and pressing [[A]] edits its points with [Node](help:vnode). Leave a brief pause between clicks so you don't double-click into point editing. Clicking elsewhere starts back at the top, and [[Shift]]-click still toggles the top shape.

## Fine nudges

Arrow keys nudge selected shapes by 1 pixel. Hold [[Shift]] for 10 pixels, or [[Alt]] for 0.1 pixels. An [art layer](help:art-layers) always moves by whole cells.
