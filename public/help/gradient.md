---
title: Gradient
group: tools
summary: Fills with a blend from the foreground color to the background color.
keywords: gradient, linear, spherical, blend, fill
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#other-tools
related: bucket
order: 5
---
The {{gradient}} **Gradient** ([[Shift+G]], sharing the [Paint Bucket](help:bucket) slot) fills with a blend from your foreground color to your background color. Drag a line across the canvas, and the fill lands when you let go.

## Options

**Shape** picks **Linear** (the default) or **Spherical**. Press [[Shift+G]] again to switch between them. Hold [[Shift]] while dragging to snap the line to 45° steps.

The gradient fills your [selection](help:selections) if one exists. Otherwise, it fills the same area a Paint Bucket click at your start point would fill, using **Tolerance**, **Contiguous**, **All layers**, **Feather**, and **Match**. A gradient counts as one [undo](help:undo) step.

## When it doesn't seem to work

- Clicking without dragging fills nothing.
- If either color in your [color pair](help:color-pair) is None, the drag fills nothing and says why.
- Pressing [[Escape]] before letting go cancels the drag.
- With the CGA or VGA [palette](help:quantize), the blend steps through the palette's colors in bands.
