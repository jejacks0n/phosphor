---
title: Art layers
group: layers
summary: Hand-drawn cells moved onto a vector layer, kept exactly as drawn.
keywords: art layer, make art layer, edit art, vector layer, cells to shape, move cells, animate cells
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/vector.md#art-layers
related: vector-layers, layers, select, wand, merge-down
order: 11
---
An **art layer** is a block of hand-drawn cells kept on a vector layer as a shape is. You can select, move, copy, delete and animate it like a shape, and it keeps your exact characters and colors instead of being converted.

## Make art layer

Select cells with [Select](help:select) or the [Magic Wand](help:wand), then choose **Make art layer** in the options row. What's drawn in the selection (typed cells, drawn cells and paint) moves from the selected drawing layer to a new art layer on the vector layer directly above it, adding a vector layer there if the one above isn't one. The view switches to VECTOR with it selected, and the canvas looks the same. It's one undo step.

The base layer and shapes aren't taken along. With the Magic Wand, only the cells it selected are taken.

## Working inside one

On VECTOR, double-click an art layer (or choose **Edit art** with Vector select) to step into it. The bar says **Editing art layer**. The usual drawing tools draw into it only. **Done**, or [[Escape]], steps out. Edits change it on every frame it's on.

## Moving one

An art layer moves by whole cells, with a drag or the arrow keys, and has no size or rotation handles.

## When it doesn't seem to work

- "Nothing is drawn in the selected cells."
- "Selection is too large for an art layer. Please select a smaller area."
- You can't make one from a hidden layer, or onto a hidden vector layer.
- In a room, it needs a vector layer directly above the selected layer; without one it says "Add a vector layer above Layer 1 first."
- Inside an art layer, Merge down, Bake, Flatten and Clear layer are off: "Exit the art layer first: this action affects the entire drawing."
