---
title: Smoothing
group: sliders
summary: Controls whether the picture scales onto the grid smoothly or sharply.
keywords: smoothing, resize, scale, sharp
related: sliders
order: 19
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#the-left-column
---
**Smoothing** picks how the picture scales to fit the grid. **High** blends pixels smoothly. **Low** keeps crisp edges and pixel details. It sits at the bottom of the **Characters** section.

## When it doesn't seem to work

- Smoothing shows only when the [base layer](help:base-layer) is picked and has an image (or a layer merged [Into the image](help:into-the-image)).
- A blank canvas has no Smoothing, and neither does the base after [Bake](help:bake) or paint, since grid pixels don't scale.
- Smoothing doesn't change what [By shape](help:by-shape) samples: those samples are always averaged.
