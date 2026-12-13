---
title: The color picker
group: colors
summary: The Colors page of the color layer: swatches, None, Recent and picking from the screen.
keywords: color picker, colors page, swatches, none, recent, eyedropper, pick from screen, hex
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#color-keys
related: color-pair, palettes-page, ice-colors, quantize
order: 5
---
The color layer opens under the color pair with two tabs, **Colors** and **Palettes**. **Colors** is the picker. **FG** and **BG** at its top choose which color you're setting, and **Swap** swaps them. **Escape**, a click outside, or opening the character palettes closes the layer.

## Full color

With **Full color** the picker is your browser's own, with the colors already in the drawing under it (**In this artwork**), and **Painted** folded below, listing the colors of your paint. While a side is None, the picker shows the color None was laid over; pressing it picks that color at once.

## With a palette

With CGA, VGA, Limited count or a Custom color list, the picker is a grid of the palette's swatches, and **None** and **Recent** sit under it. The arrow keys move between swatches, [[Enter]] picks one and closes, and [[Space]] picks one and leaves it open.

A swatch under a "no" sign can't be made with the current slider settings (Saturation at 0 makes only grays). With **iCE colors** off, the bright colors on the background side have a small spark: as the background of a typed character they blink. See [iCE colors](help:ice-colors).

## Pick from the screen

The eyedropper beside **Swap** (Chrome, Edge and the desktop app) takes a color from anywhere on your screen, another app included. **Escape** puts it away. The Picker tool takes colors from the drawing.

## On VECTOR

The same picker sets a shape's Fill or Stroke. For Stroke it also has the width, alignment, caps and joins.

## When it doesn't seem to work

- You can't choose a color the palette doesn't have: pick it in Full color, or change the palette ([Palettes](help:palettes-page)).
- While the settings are locked in a room, the palette's list can't be changed, but colors can still be picked.
