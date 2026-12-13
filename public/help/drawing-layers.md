---
title: Drawing layers
group: layers
summary: Layers that hold typed text, drawn cells and paint.
keywords: drawing layer, edit layer, cells, paint, characters, layer 1
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#the-edit-layer
related: layers, layer-chars, merging
order: 3
---
A drawing layer (the first is "Layer 1", the edit layer) holds what you draw: typed text, cells from the Pencil's lines and Shapes, pasted cells, and paint. It covers the layers under it, and the last edit to a cell wins.

## Paint and characters

- Paint covers half-cells, so it shows through a cell's character: paint on the top half colors the cell's background, on the bottom half its foreground.
- Typing or drawing cells over paint replaces the paint in those cells.
- Your characters stay yours: a cell you typed, pasted or opened keeps its character, and paint over it tints it.

## When it doesn't seem to work

- A new drawing has only the base, so the tools draw on the base until you add a layer.
- A hidden layer can't be drawn on.
