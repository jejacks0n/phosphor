---
title: Merge down
group: layers
summary: Puts the selected layer into the layer under it.
keywords: merge down, merge, combine layers, layer below, selection, merge layer
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#merge-down
related: merging, into-the-image, layer-actions, blending, moving-between-layers
order: 7
---
**Merge down** puts the selected layer into the layer under it, and the merged layer leaves the stack. The canvas looks the same afterward, and Undo brings the layer back.

## Where it is

- The toolbar's **Merge down** button (in **Actions** on a narrow screen), and a row's **⋯** menu in LAYERS: both merge the whole layer.
- The Select tool's row: with a selection, it merges only what's drawn inside it and the layer keeps the rest; without one, the whole layer.
- On VECTOR with shapes selected, the toolbar's button moves or presses only those shapes.

## What it does

- Drawing layer into drawing layer: its cells and paint are written over the lower layer's, and paint stays paint, so the paint tools keep working on it.
- Vector layer into a drawing layer: its shapes become paint there. Into another vector layer, they move and stay shapes.
- Into the base, it asks how: see [Into the image](help:into-the-image).
- Into a layer with other character settings, it asks first, since some characters may change. **Merge into** and the layer's name goes ahead.

More on how this works is in [Merging](help:merging).

## When it doesn't seem to work

- "The base layer is already at the bottom and cannot merge down."
- "Character cells cannot merge into a vector layer. Use Make art layer instead." (see [Art layers](help:art-layers)).
- In an animation with more than one frame, a layer can't merge into the shared base: it says it's only available for single-frame artwork.
- A hidden layer, or the one under it, refuses it: "Make the layer visible to merge it".
- In a room only the host merges, and it warns that merging down can't be undone there.
- Inside an art layer: "Exit the art layer first: this action affects the entire drawing."
