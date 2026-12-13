---
title: Moving things between layers
group: layers
summary: Which control puts something onto a different layer, and what lands where.
keywords: move between layers, layers, merge, paste, art layer, all layers, selection, which layer
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#moving-things-between-layers
related: merge-down, art-layers, layers, selections
order: 14
---
Tools work on the selected layer, so moving something to another layer is done with one of these.

- [Merge down](help:merge-down) puts a whole layer (or, with the Select tool's row, what's inside a selection) into the layer under it.
- [Make art layer](help:art-layers) moves the drawn cells in a selection up onto a vector layer, kept exactly as drawn. Cells can't merge into a vector layer, since cells can't become shapes.
- A paste lands on the selected layer, as one: the base's cells, then each layer's cells and paint over the one under it, then what shapes showed. A block keeps floating on the layer it was pasted on, whatever you select meanwhile.
- A selection's copy, cut, moves, flips and rotations act on the selected layer alone. Turn on **All layers** in the Select or Magic Wand row to act on every drawing layer that shows; each layer's part stays on its own layer.

Reordering a layer moves the whole layer, not what's on it: see [Adding and managing layers](help:layer-actions).

## When it doesn't seem to work

- A hidden layer can't be drawn on, pasted onto or merged: "Make the layer visible to draw on it".
- If a selection's Delete seems to do nothing, what you selected is on another layer.
