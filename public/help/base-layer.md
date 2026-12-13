---
title: The base layer
group: layers
summary: Your picture, converted into character cells, and the sliders that shape it.
keywords: base, base layer, picture, converter, pinned characters, bake, flatten, smoothing
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#the-base-layer
related: layers, merging, sliders
order: 2
---
The base layer holds your source image. The converter shrinks the picture to the grid, takes two colors per cell (top half and bottom half), then picks a character from your **Characters** set the way **Choose characters** says.

## Editing the base

- Painting, erasing and swapping colors change the base's own pixels, laid over the converted image. They're exact: never resampled or put through the image filters.
- Your original image is never changed, unless you **Bake**.
- Characters pinned on the base (from an opened file, Merge down or Flatten) stay as they are.

## The sliders

The Transforms, Adjustments and Image filters change the picture before it's converted. **Bake** makes the picture as it looks now your image and puts those sliders back to neutral.

## When it doesn't seem to work

- Image filters only work with the base selected, and only with a picture. On a blank canvas, or after Flatten, a note says so.
- Nothing is under the base, so **Merge down** is off on it.
