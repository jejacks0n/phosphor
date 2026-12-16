---
title: Dimensions
group: start
summary: The grid's size in columns and pixel rows, and what resizing does.
keywords: dimensions, columns, rows, size, grid, resize, lock aspect ratio, canvas
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#when-the-grid-changes
related: opening, base-layer, crop
order: 5
---
**Dimensions** sets the canvas width in columns and height in pixel rows. Two pixel rows make one character row. A size you type applies on [[Enter]], [[Tab]], or a click elsewhere; [[Escape]] puts the field back.

## Resizing and aspect ratio

When you have drawn anything or have a drawing step to [undo](help:undo), resizing keeps your art in place. Columns and rows are added or cut at the right and bottom. Anything cut off comes back if you make the grid larger again. When nothing is drawn and there's no drawing step to undo (a size change, a slider or a selection doesn't count), resizing converts the [base image](help:base-layer) again at the new size.

Each size change is one undo step. Turn on {{lock}} **Lock aspect ratio** to keep the shape proportional. You can also [crop](help:crop) to a selection.

## Limits

A drawing can be up to 300 columns wide, 5,000 lines tall, and 500,000 cells in all.

## When it doesn't seem to work

In a [shared room](help:drawing-together), resizing asks first because it can't be undone and clears your undo history. In an [animation](help:animation), the grid can grow only as far as the frames allow.
