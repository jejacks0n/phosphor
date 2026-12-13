---
title: Smoothing
group: sliders
summary: How the picture is scaled onto the grid: smooth or sharp.
keywords: smoothing, resize, scale, sharp
related: sliders
order: 19
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#the-left-column
---
**Smoothing** controls how the image resizes onto the grid. **High** blends smoothly. **Low** keeps sharp edges and pixel details. It's the last row of the Layer section.

## When it doesn't seem to work

- It shows only with the base selected, and only where it changes something: a picture, or a picture merged down onto the base.
- A blank canvas has none, and still has none after a Bake or paint on the base, since there's nothing finer than a grid pixel to scale.
- Smoothing doesn't change the samples By shape reads: they're always averaged.
