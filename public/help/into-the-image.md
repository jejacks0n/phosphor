---
title: Into the image
group: layers
summary: Merges a layer into the base, crisp or blended with the picture.
keywords: blend into source image, keep crisp cells, into the image, merge into base, picture, image filters, you give up
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#merge-down
related: merge-down, bake, base-layer, merging
order: 8
---
When {{merge-down}} [Merge down](help:merge-down) puts a layer into the [base](help:base-layer), Phosphor asks how. Pick **Keep crisp cells** or **Blend into source image**. The canvas looks the same either way right after, though each choice changes what you can do next.

## Keep crisp cells

Paint and cells become base pixels just as they look. Typed or drawn characters get pinned on the base. Nothing resamples, and [image filters](help:image-filters) like [Edges](help:edges) and [Sharpen](help:sharpen) never touch them. Shapes from a [vector layer](help:vector-layers) press into base pixels and stop being shapes.

## Blend into source image

The layer blends into the picture itself, characters included. Every [slider](help:sliders) and image filter now works on it live. On large drawings this takes a few seconds, and [character settings](help:layer-chars) lock until it ends.

The prompt lists what you **give up** when it applies. Typed, shape, or [Half-block](help:draw-with) blocks convert again, so some blocks may shift while letters and lines stay. A layer with its own character settings redraws in the base's settings. The picture resizes to working size like [Bake](help:bake), so filters like Edges can shift a bit.

## When it doesn't seem to work

- With the [Select](help:select) row's Merge down, only cells inside the selection go in.
- With a [Limited count](help:colorCount) palette, the palette recalculates from the merged image, so colors can shift.
- If your graphics card can't process an image that large, Phosphor keeps crisp cells instead.
- In a [shared room](help:drawing-together), only the host can merge, and it can't be undone there.
