---
title: Dimensions
group: start
summary: The grid's size in columns and rows of pixels, and what resizing does.
keywords: dimensions, columns, rows, size, grid, resize, lock aspect ratio, canvas
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#when-the-grid-changes
related: opening, base-layer, crop
order: 5
---
**Dimensions** is the canvas width in columns and height in pixel rows. Two pixel rows make one character row. A size you type applies on [[Enter]], [[Tab]] or a click elsewhere; [[Escape]] puts the field back.

## What a resize does

- With anything drawn, or any drawing step to undo, a resize is a canvas resize: everything stays where it is, and columns and rows are added or removed at the right and bottom. What a shrink cuts off comes back if you make the grid bigger again.
- With nothing drawn and nothing to undo, a resize rescales: the image is converted again at the new size.
- Each change of size is one undo step. **Lock aspect ratio** keeps the shape.

## Limits

Up to 300 columns, 5,000 lines and 500,000 cells in all.

## When it doesn't seem to work

- In a room, a size change can't be undone and clears your undo history, so it asks first.
- With a movie, the grid can only grow as far as the frames allow.
