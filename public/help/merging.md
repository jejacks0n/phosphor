---
title: Merge down, Bake and Flatten
group: layers
summary: Ways to put layers and picture together without changing how the art looks.
keywords: merge down, bake, flatten, merging, blend into source image, keep crisp cells
video: walkthrough@7:51
chapter: Merging, blended
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#moving-things-between-layers
related: layers, base-layer, layer-chars, merge-down, into-the-image, bake, flatten-layers
order: 5
---
None of these changes how the canvas looks. Undo brings back what they took (in a room, they can't be undone).

- [Merge down](help:merge-down) puts the selected layer into the layer under it.
- [Into the image](help:into-the-image) is what Merge down asks when the layer goes into the base: **Keep crisp cells** or **Blend into source image**.
- [Bake](help:bake) makes the picture as it looks now your image, and puts the sliders back to neutral.
- [Flatten](help:flatten-layers) turns everything the drawing shows into plain cells and removes the image.

## When it doesn't seem to work

- All of them are refused while a layer they read is hidden: show it first.
- In a room, only the host merges, bakes or flattens.
- Inside an art layer they're off, since they change the whole drawing: choose **Done** first.
