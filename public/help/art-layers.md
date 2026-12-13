---
title: Art layers
group: layers
summary: Hand-drawn cells moved onto a vector layer and kept as drawn.
keywords: art layer, make art layer, edit art, vector layer, cells to shape, move cells, animate cells
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/vector.md#art-layers
related: vector-layers, layers, select, wand, merge-down
order: 11
---
An **art layer** holds hand-drawn cells on a [vector layer](help:vector-layers) like a vector shape. You can pick, move, copy, delete, and [animate](help:animation) it. It keeps your exact characters and colors instead of re-converting them.

## Making an art layer

Select cells with [Select](help:select) or the [Magic Wand](help:wand). Then click **Make art layer** in the options row. Typed cells, drawn cells, and paint move from your [drawing layer](help:drawing-layers) onto the vector layer right above it. If no vector layer sits above, Phosphor adds one. The tab switches to [VECTOR](help:vector) with the new art layer picked, in one [undo](help:undo) step.

Cells on the [base layer](help:base-layer) and vector shapes stay put. With the Magic Wand, only the matched cells move.

## Editing and moving

On VECTOR, double-click an art layer to step inside, or pick **Edit art** with [Vector select](help:vselect). The bar reads **Editing art layer**, and draw tools draw into it alone. Click **Done** or press [[Escape]] to step out. Edits apply on every frame that holds the art layer.

Drag an art layer or use arrow keys to move it. It snaps to whole cells and has no scale or rotate handles.

## When it doesn't seem to work

- "Nothing is drawn in the selected cells."
- "Selection is too large for an art layer. Please select a smaller area."
- You can't make an art layer from or onto a [hidden layer](help:layer-actions).
- In a [shared room](help:drawing-together), a vector layer must sit directly above your layer, or it says: "Add a vector layer above Layer 1 first."
- Inside an art layer, [Merge down](help:merge-down), [Bake](help:bake), [Flatten](help:flatten-layers), and [Clear layer](help:layer-actions) stay off: "Exit the art layer first: this action affects the entire drawing."
