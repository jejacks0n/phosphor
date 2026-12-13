---
title: Vector layers
group: layers
summary: Layers that hold shapes and art layers, drawn at a place in the stack.
keywords: vector layer, shapes, art layer, stack, vector
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/vector.md#how-vector-shapes-work
related: layers, vector, merging, art-layers
order: 4
---
A vector layer holds editable shapes and art layers. Its shapes are drawn where the layer sits in the stack, and a new shape goes on the selected vector layer. The first shape brings a vector layer directly on the base.

## What it does to the picture

- Shapes directly on the base are converted with the picture, so the color sliders, the palette and Dither reach them (the image filters don't).
- A vector layer higher up converts against everything below it.
- A vector layer stays when its last shape is deleted.

## When it doesn't seem to work

- Merge down, Bake and Flatten treat vector layers in their own ways; see Merge down, Bake and Flatten.
- You can't step into an art layer on a hidden vector layer.
