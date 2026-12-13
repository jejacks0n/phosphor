---
title: Merge down
group: layers
summary: Combines the selected layer into the layer below it.
keywords: merge down, merge, combine layers, layer below, selection, merge layer
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#merge-down
related: merging, into-the-image, layer-actions, blending, moving-between-layers
order: 7
---
{{merge-down}} **Merge down** puts the picked [layer](help:layers) into the layer below it. The top layer leaves the list. The canvas looks the same, and [Undo](help:undo) brings the layer back.

## Where to find it

Click {{merge-down}} **Merge down** in the toolbar, or under **Actions** on a narrow screen. You can also pick **Merge down** in a layer's {{more}} menu. Both merge the whole layer. On the [Select](help:select) row, Merge down merges only what sits inside your [selection](help:selections), leaving the rest on the layer.

On [VECTOR](help:vector) with shapes picked, the toolbar button moves or presses only those shapes.

## What gets merged

One [drawing layer](help:drawing-layers) merged into another copies cells and paint down. Paint stays paint, so paint tools keep working on it. A [vector layer](help:vector-layers) merged into a drawing layer turns its shapes into paint. Merged into another vector layer, shapes stay shapes.

Merging into the [base](help:base-layer) asks how to combine them ([Into the image](help:into-the-image)). Merging into a layer with other [character settings](help:layer-chars) asks first. Click **Merge into** and the layer's name to go ahead. See [Merging](help:merging) for more.

## When it doesn't seem to work

- "The base layer is already at the bottom and cannot merge down."
- "Character cells cannot merge into a vector layer. Use Make art layer instead." See [Art layers](help:art-layers).
- In a multi-frame [animation](help:animation), layers can't merge into the shared base. It's only for single-frame art.
- If either layer is hidden, Phosphor says: "Make the layer visible to merge it".
- In a [shared room](help:drawing-together), only the host can merge, and it warns that you can't undo it.
- Inside an art layer, Phosphor says: "Exit the art layer first: this action affects the entire drawing."
