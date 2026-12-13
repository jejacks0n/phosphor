---
title: Rulers and guides
group: tools
summary: Measure in characters along the edges, and drag guide lines out of the rulers.
keywords: rulers, guides, clear guides, zero, origin, measure, align, snap, opacity
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/rulers.md
related: hand, mirror-drawing, zoom
order: 17
---
Rulers measure characters along the top and left edges of the ANSI and VECTOR views, and guides are reference lines you drag out of them. Neither is ever part of the art or an export. Choose the [Hand](help:hand) and check **Rulers** in its options row (off at first; kept in your browser). **Opacity** makes the rulers see-through; guides and the pointer's measurements stay fully visible.

## Guides

With the Hand chosen, or [[Space]] held with another tool:

- Drag down from the top ruler for a horizontal guide, right from the left ruler for a vertical one.
- Drag a guide to move it; a label shows its distance from zero.
- Drag it back onto a ruler, or off the view, to delete it. The label says **Remove** before you let go.
- **Clear guides** removes them all, including any hidden past the edge. It's off when there are none.

Guides snap to cell edges and cell centers.

## Zero

Each ruler counts from its zero, marked by a triangle. Drag a triangle to move it with any tool, or the **⋯** where the rulers meet to move both. Double-click a triangle to reset that ruler; **Reset positions** in the **⋯** menu resets both. A cell is counted 1 and -1 either side of a zero between cells, and the cell under a zero in its middle is 0.

## Kept with the drawing

Guides and zeros are saved in your browser for each drawing and come back when you reopen it. Moving one isn't an undo step, and a smaller drawing hides guides past its edge until it grows back.

## When it doesn't seem to work

- Turning **Rulers** off hides rulers and guides without deleting them.
- Other tools can't move or make guides, so a stroke never catches one: use the Hand or hold [[Space]].
