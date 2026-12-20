---
title: Layers overview
group: layers
summary: The base, vector layers, and drawing layers, from bottom to top.
keywords: layers, stack, base, vector, drawing layer, add layer, rename, duplicate, delete, hide, eye, reorder
video: walkthrough@4:01
chapter: Layers
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#the-layers-list
related: base-layer, drawing-layers, vector-layers, merging, layer-chars, preview, merge-down, layer-actions, blending
order: 1
---
Layers stack from bottom to top, so upper layers cover lower ones. The **LAYERS** panel in the right sidebar lists them with the top layer first.

## The three layer kinds

The [base layer](help:base-layer) holds your source image turned into character cells. [Vector layers](help:vector-layers) hold editable shapes and [art layers](help:art-layers). [Drawing layers](help:drawing-layers) hold what you paint, draw, and type.

Every tool acts on the selected layer. Picking a vector layer switches the view to [VECTOR](help:vector).

## Managing the list

Click {{add-cells}} **Add layer** or {{add-vector}} **Add vector layer** to place a new layer above the one picked. A drawing holds up to 64 layers. Drag a layer row to reorder it, or open its {{more}} menu to **Rename**, **Duplicate**, **Delete**, [Merge down](help:merge-down), **Move up**, or **Move down**, and to a [plugin](help:plugins)'s settings on it. See [Adding and managing layers](help:layer-actions).

Click {{eye}} on a row to hide or show that layer. Hidden layers drop out of the screen and exports without losing any art.

## When it doesn't seem to work

You can't draw, erase, fill, type, paste, or merge onto a hidden layer, so show it first. Adding and duplicating layers turn off when you reach 64 layers.
