---
title: How layers stack
group: layers
summary: The base, vector layers and drawing layers, from bottom to top.
keywords: layers, stack, base, vector, drawing layer, add layer, rename, duplicate, delete, hide, eye, reorder
video: walkthrough@4:01
chapter: Layers
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#the-layers-list
related: base-layer, drawing-layers, vector-layers, merging, layer-chars, preview, merge-down, layer-actions, blending
order: 1
star: true
---
Everything is organized into layers, stacked from bottom to top. Upper layers cover the layers beneath them. The **LAYERS** panel in the right sidebar lists them, starting from the top.

## The kinds

- The **base layer** holds your image, converted into character cells.
- **Vector layers** hold editable shapes and art layers.
- **Drawing layers** are where you draw, paint and type.

Every tool acts on the selected layer. Selecting a vector layer shows the VECTOR view.

## The list

- **Add layer** and **Add vector layer** put a new one directly above the selected layer. A drawing holds up to 64 layers.
- Drag a layer to reorder it. Each row's **⋯** menu has **Rename**, **Duplicate**, **Delete**, **Merge down**, **Move up** and **Move down**.
- The eye hides or shows a layer. Hidden layers leave the screen and the exports; nothing on them is lost.

## When it doesn't seem to work

- You can't draw, erase, fill, type, paste or merge onto a hidden layer. Show it first.
- Add layer is off at 64 layers.
