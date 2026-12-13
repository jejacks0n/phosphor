---
title: Resetting sliders
group: sliders
summary: Put one group of sliders, or every slider, back to default.
keywords: reset, reset all sliders, defaults, sliders, transforms, adjustments, image filters, undo
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#the-sliders-and-undo
related: sliders, nothing-changed, image-filters, command-list
order: 21
---
## Resetting one section

**Transforms**, **Adjustments**, and [Image filters](help:image-filters) each show **Reset** next to their title. Click **Reset** to restore that group in one [undo](help:undo) step. [Threshold's](help:threshold) and [Edges'](help:edges) colors reset too. [Colorize's](help:colorizeStrength) color stays.

Each plugin filter has its own **Reset** button. **Reset** on Image filters leaves plugin filters alone.

## Reset all sliders

Run **Reset all sliders** from the [command list](help:command-list) ([[Cmd+K]]). It restores every slider at once in one undo step, plugin filters too. Your [palette](help:quantize), [Dither](help:dither), [glyphs](help:chars), and [size](help:cols) stay put.

## When it doesn't seem to work

- In a [shared room](help:drawing-together), only the host sets controls, so **Reset** and **Reset all sliders** lock for guests and artists.
- Inside an [art layer](help:art-layers), controls lock until you step out.
- On a new canvas, every slider starts at default, so there's nothing to reset.
