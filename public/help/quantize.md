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
The **Color palette** in the Drawing section sets the colors the art can use. **Full color** keeps 24-bit color. **VGA** and **CGA** reduce to the classic 256-color and 16-color palettes. **Limited count** picks the best colors from what you see, and the **Color count** sets how many. **Custom color list** uses only the hex colors you enter.

## It applies to everything

The palette applies to every layer, so a `.ans` export always fits it. Paint and shapes take the palette's colors on every layer. In an animation there's one palette for the whole movie.

## When it doesn't seem to work

- Dither needs a palette; on Full color it isn't offered.
- With Limited count, the palette updates when you finish a stroke, shape or run of typing, not while you paint.
- Changing the palette is not an undo step: undo afterward takes back the edit you made before it.
