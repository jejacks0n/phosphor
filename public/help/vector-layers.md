---
title: Vector layers
group: layers
summary: Layers that hold shapes and art layers at a place in the stack.
keywords: vector layer, shapes, art layer, stack, vector
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/vector.md#how-vector-shapes-work
related: layers, vector, merging, art-layers
order: 4
---
A vector layer holds editable [shapes](help:vector) and [art layers](help:art-layers). Shapes draw at that layer's spot in the [stack](help:layers). New shapes go on the selected vector layer. Click **Add vector layer** in **LAYERS** to add one right above the selected layer. Adding an [SVG](help:svg-import) to a drawing that has none brings one right above the [base](help:base-layer).

## How shapes convert

Shapes right above the base convert with the picture. Color [sliders](help:sliders), your [palette](help:quantize), and [Dither](help:dither) reach them. [Image filters](help:image-filters) don't.

Shapes on higher vector layers convert over everything below them. A vector layer stays in the list even if you delete its last shape.

## When it doesn't seem to work

[Merge down](help:merge-down), [Bake](help:bake), and [Flatten](help:flatten-layers) each handle vector layers their own way. You also can't step into an art layer on a [hidden](help:layer-actions) vector layer.
