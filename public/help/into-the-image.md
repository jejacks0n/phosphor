---
title: Into the image
group: layers
summary: Merging a layer into the picture, crisp or blended with the source image.
keywords: blend into source image, keep crisp cells, into the image, merge into base, picture, image filters, you give up
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#merge-down
related: merge-down, bake, base-layer, merging
order: 8
---
When **Merge down** puts a layer into the base, it asks how. The two answers are **Keep crisp cells** and **Blend into source image**. A layer's own paint and cells look the same either way on the canvas; what differs is what they can do afterward.

## Keep crisp cells

Paint and cells become the base's pixels exactly as they show, and typed or drawn characters are pinned on the base. Nothing is resampled, and the image filters (Edges, Sharpen and the rest) never touch them. A vector layer's shapes are pressed into the base's pixels and stop being shapes.

## Blend into source image

The layer becomes part of the picture itself, characters included, so every slider and image filter applies to it, live, like the photo. It can take a few seconds on a large drawing, and character settings can't be changed until it's done.

The question lists what you **give up** with it, where it applies:

- Some blocks (typed, from shapes or from Half-block) are drawn into the image and picked again, so some can change. Letters and lines stay as they are.
- A layer with character settings of its own is redrawn in the base's.
- The picture is resized to its working size, like [Bake](help:bake), so filters like Edges may shift slightly.

## When it doesn't seem to work

- With the Select tool's Merge down, only what's inside the selection goes in.
- With a Limited count palette, the palette is worked out again from the merged picture, so some colors can shift.
- If the graphics card can't process a picture that long, it merges exactly instead.
- In a room, only the host merges, and it can't be undone there.
