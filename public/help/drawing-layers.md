---
title: Drawing layers
group: layers
summary: Layers that hold typed text, drawn cells, and paint.
keywords: drawing layer, edit layer, cells, paint, characters, layer 1
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#the-edit-layer
related: layers, layer-chars, merging
order: 3
---
A drawing layer (starting with "Layer 1") holds what you make on the canvas. That includes typed text, [Pencil](help:pencil) lines, [Shapes](help:shapes), pasted cells, and [paint](help:brush). Each layer covers the ones under it, and your last edit to a cell wins.

## Paint and characters

Paint covers half-cells, so a cell's own character shows through. Paint on the top half colors the background, while paint on the bottom half colors the foreground. Typing or drawing cells over paint replaces the paint in those cells.

Cells you type, paste, or open keep their characters. Painting over them tints their colors without replacing the character.

## When it doesn't seem to work

A blank canvas starts with only the [base layer](help:base-layer), so tools draw on the base until you [add a layer](help:layer-actions). You also can't draw on a hidden layer.
