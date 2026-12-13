---
title: Merge down, Bake and Flatten
group: layers
summary: Ways to combine layers and your picture without changing how the art looks.
keywords: merge down, bake, flatten, merging, blend into source image, keep crisp cells
video: walkthrough@7:51
chapter: Merging, blended
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#moving-things-between-layers
related: layers, base-layer, layer-chars, merge-down, into-the-image, bake, flatten-layers
order: 5
---
These actions combine your [layers](help:layers) without changing how the canvas looks. [Undo](help:undo) brings back what they removed when working alone, though they can't be undone in a [shared room](help:drawing-together).

- {{merge-down}} [Merge down](help:merge-down) combines the selected layer into the layer under it.
- [Into the image](help:into-the-image) appears when merging into the [base](help:base-layer), letting you pick **Keep crisp cells** or **Blend into source image**.
- {{bake}} [Bake](help:bake) locks your [sliders](help:sliders) into a new base image and resets them.
- {{flatten}} [Flatten](help:flatten-layers) turns the whole drawing into plain cells and removes the base image.

## When it doesn't seem to work

- All of them refuse to run if a layer they read is [hidden](help:layer-actions), so show it first.
- In a shared room, only the host can merge, bake, or flatten.
- Inside an [art layer](help:art-layers), they stay off because they change the whole drawing. Click **Done** first.
