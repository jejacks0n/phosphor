---
title: Eraser
group: tools
summary: Erases the selected layer, in whole cells or in pixels.
keywords: eraser, erase, hard, soft, flow, size, cell, pixel
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#erasing
related: brush, layers, pen-pressure
order: 3
---
The **Eraser** ([[E]]) erases the selected layer. On a drawing layer it removes that layer's paint and cells, and the layers over and under it stay. On the base it turns cells black with a pinned space, and your edits on top stay.

## Hard or Soft

- **Hard** (the start) is a square that clears everything under it at once. With Grid on **Cell** it clears whole cells at **Size · cells**; on **Pixel** it clears pixels at **Size · px**.
- **Soft** is round with a feathered edge, like the Brush. It takes paint away a little with each pass, as much as its **Flow** says. It takes paint, not typed characters.
- `Shift+]` makes it Hard and `Shift+[` Soft.

## When it doesn't seem to work

- You can't erase on a hidden layer: make the layer visible.
- Erasing on the base leaves your layers' edits alone, so something may still show from a layer above.
