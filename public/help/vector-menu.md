---
title: The right-click menu and picking shapes
group: vector
summary: Every shape command in one menu, stepping down through stacked shapes, and fine nudges.
keywords: right-click, context menu, overlapping, stacked, click again, nudge, alt, arrow, vector select
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/vector.md#the-right-click-menu
related: vselect, shape-actions, vector-groups
order: 9
---
## The right-click menu

Right-click on VECTOR for the selected shapes' commands: **Group**, **Ungroup**, **Make clip**, **Release clip**, **Step into group**, **Step out**, **Duplicate**, **To front**, **To back**, **Delete**, **Join**, **Add** and **Subtract**, with their keys. It always lists them all. The ones that can't run now are dimmed, and their tooltip says why.

- A right-click on something that isn't selected selects it first. On a spot where something selected is, or on empty canvas, the selection stays.
- The up and down arrow keys walk the items, [[Enter]] picks one, and [[Esc]] or [[Tab]] closes it. While it's open, no other key reaches the shapes.
- On a Mac, [[Ctrl]]-click opens it too. A touch screen has no long press for it.
- While you're drawing a Pen shape or dragging, a right-click does nothing.

## Clicking again to step down

Where shapes overlap, click again in the same place for the shape under the one selected, and again for the next one down; after the bottom one it goes back to the top. A drag then moves the one you picked. Leave a moment between clicks, since two quick clicks edit the points. To edit the points of the shape you reached, press [[A]]. A click elsewhere starts over from the top, and [[Shift]]-click still adds or removes the top one.

## Fine nudges

The arrow keys nudge the selection one pixel, [[Shift]] ten, and [[Alt]] a tenth of a pixel, for placing a shape finely. An art layer still moves by whole cells.
