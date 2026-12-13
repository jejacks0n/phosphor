---
title: Colors
group: colors
summary: Full color, a palette, or a number of colors.
keywords: colors, palette, full color, vga, cga, limited count, custom
related: palettes, dither, ditherStyle, ice-colors, colorCount, ascii-colors
order: 1
video: walkthrough@5:07
chapter: Color palettes
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#colors-and-the-palette
---
The **Color palette** menu in **Drawing** sets which colors your art can use. **Full color** keeps 24-bit color. **VGA** and **CGA** snap to classic 256-color and 16-color palettes. **Limited count** picks the best colors from what you see, with [Color count](help:colorCount) choosing how many. [Custom color list](help:custom-colors) uses only the hex colors you pick.

## Across layers and frames

The palette applies to every layer, so a [`.ans` export](help:export-ansi) always fits it. Paint and shapes take the palette's colors on every layer. In an [animation](help:animation), one palette covers the whole movie.

## When it doesn't seem to work

- [Dither](help:dither) needs a palette, so it hides on Full color.
- With Limited count, the palette updates after you finish a stroke, shape, or run of typing, not mid-stroke.
- Changing the palette isn't an [undo](help:undo) step. Undo after changing it takes back your last edit instead.
