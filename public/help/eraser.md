---
title: Eraser
group: tools
summary: Erases the selected layer, in whole cells or in pixels.
keywords: eraser, erase, hard, soft, flow, size, cell, pixel
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#erasing
related: brush, layers, pen-pressure
order: 3
video: https://vimeo.com/1256011323
poster: eraser.jpg
---
The {{eraser}} **Eraser** ([[E]]) clears the selected [layer](help:layers). On a [drawing layer](help:drawing-layers), it removes that layer's paint and cells while leaving other layers alone. On the [base layer](help:base-layer), it turns cells black with a pinned space, keeping edits on higher layers.

## Hard or Soft

**Hard** (the default) is a square that clears everything under it at once. When **Grid** is on **Cell**, it clears whole cells at **Size · cells**. When **Grid** is on **Pixel**, it clears pixels at **Size · px**.

**Soft** is round with a feathered edge, like the [Brush](help:brush). It removes paint gradually with each pass based on **Flow** and [pen pressure](help:pen-pressure). It clears paint, not typed characters. Press [[Shift+]]] for Hard and [[Shift+[]] for Soft.

## When it doesn't seem to work

You can't erase on a [hidden layer](help:layer-actions), so show the layer first. Erasing on the base leaves higher layers intact, so art above may still show through.
