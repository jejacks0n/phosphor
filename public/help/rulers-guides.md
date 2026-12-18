---
title: Rulers and guides
group: tools
summary: Measure characters along the edges and drag guide lines from the rulers.
keywords: rulers, guides, clear guides, zero, origin, measure, align, snap, opacity
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/rulers.md
related: hand, mirror-drawing, zoom
order: 17
video: https://vimeo.com/1256011365
poster: rulers-guides.jpg
---
Rulers measure characters along the top and left edges of the [ANSI](help:renderStyle) and [VECTOR](help:vector) views. Guides are reference lines you drag out of them. Neither ever shows in exports.

Pick the [Hand](help:hand) and check **Rulers** in its options row (off by default, saved in your browser). **Opacity** fades the rulers while keeping guides and measurements easy to read.

## Guides

With the Hand picked, or while holding [[Space]] with another tool, drag down from the top ruler for a horizontal guide or right from the left ruler for a vertical one. Guides snap to cell edges and cell centers, and a label shows their distance from zero.

Drag a guide back onto a ruler or off the view to delete it; the label reads **Remove** before you let go. **Clear guides** deletes all guides, including any past the edge, and turns off when none exist.

## Zero

Each ruler counts from a zero triangle. Drag a triangle with any tool to move that ruler's zero, or drag {{more}} where the rulers meet to move both. Double-click a triangle to reset one ruler, or pick **Reset positions** in the {{more}} menu to reset both.

A cell counts 1 and -1 on either side of a zero between cells. A cell centered under zero counts as 0.

## Saved per drawing

Guides and zero positions save in your browser for each drawing and return when you reopen it. Moving them isn't an [undo](help:undo) step. Shrinking a drawing hides guides past the edge until it grows back.

## When it doesn't seem to work

Turning **Rulers** off hides rulers and guides without deleting them. Other tools can't grab or make guides so strokes never snag on them; switch to the Hand or hold [[Space]].
