---
title: The color picker
group: colors
summary: The Colors page of the color layer: swatches, None, Recent, and screen picking.
keywords: color picker, colors page, swatches, none, recent, eyedropper, pick from screen, hex
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#color-keys
related: color-pair, palettes-page, ice-colors, quantize
order: 5
---
The color layer under the [color pair](help:color-pair) has **Colors** and **Palettes** tabs. **Colors** is the picker. Click **FG** or **BG** at the top to pick which slot you're setting, or click {{swap}} **Swap** to switch them. Press [[Escape]], click outside, or open [character palettes](help:char-palette) to close it.

## Full color

On **Full color**, the picker uses your browser's color picker. Below it sit **In this artwork** and a folded **Painted** group listing colors already in your drawing. When a slot is **None**, the picker shows the color it replaced; click that color to bring it back.

## With a palette

On CGA, VGA, Limited count, or a Custom color list, the picker shows a grid of swatches with **None** and **Recent** below. Use arrow keys to move across swatches, [[Enter]] to pick and close, or [[Space]] to pick and stay open.

A swatch with a "no" sign can't be made under your current sliders (for instance, [Saturation](help:saturation) at 0 makes only grays). When [iCE colors](help:ice-colors) is off, bright background swatches show a spark to mark that typed characters there blink.

## Pick from screen and VECTOR

Click {{picker}} beside {{swap}} **Swap** (in Chrome, Edge, and the desktop app) to pick a color anywhere on your screen, even from another app. Press [[Escape]] to cancel. The [Eyedropper](help:picker) tool picks from your drawing.

On [VECTOR](help:vector), the picker sets a shape's [Fill and stroke](help:fill-stroke). For Stroke, it also shows width, alignment, caps, and joins.

## When it doesn't seem to work

You can't pick a color missing from your palette; switch to Full color or change palettes ([The Palettes page](help:palettes-page)). When settings lock in a [shared room](help:drawing-together), you can still pick colors even though the palette list can't change.
