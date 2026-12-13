---
title: Moving things between layers
group: layers
summary: Which controls move art to another layer, and where edits land.
keywords: move between layers, layers, merge, paste, art layer, all layers, selection, which layer
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#moving-things-between-layers
related: merge-down, art-layers, layers, selections
order: 14
---
Drawing tools work only on the layer you picked. To move art onto another [layer](help:layers), use one of these controls.

## Merging and art layers

[Merge down](help:merge-down) puts a whole layer into the layer below it. With [Select](help:select), you can also merge just the cells inside a [selection](help:selections).

[Make art layer](help:art-layers) lifts drawn cells from a selection onto a [vector layer](help:vector-layers) and keeps them as drawn. Cells can't merge down into a vector layer since cells can't become shapes.

## Pasting and All layers

Pasting drops a flat block onto the picked layer. That block holds the base's cells, each layer's cells and paint over it, and visible shapes. A pasted block floats on the layer where you pasted it, even if you pick another layer first.

Copy, cut, move, flip, and rotate normally act on the picked layer alone. Turn on **All layers** on the Select or [Magic Wand](help:wand) row to affect all visible [drawing layers](help:drawing-layers). Each layer's part stays on its own layer. Moving a row in [LAYERS](help:layer-actions) moves the whole layer, not what sits on it.

## When it doesn't seem to work

You can't draw, paste, or merge onto a [hidden layer](help:layer-actions), and Phosphor says: "Make the layer visible to draw on it". If **Delete** does nothing, what you picked sits on another layer.
