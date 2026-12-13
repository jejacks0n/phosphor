---
title: Color ASCII
group: colors
summary: How Color ASCII draws ink, uses palettes, and handles paint.
keywords: color ascii, ink, palette, snap, ascii colors, ink on black, art style
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/characters.md#how-the-converter-picks-characters
related: quantize, charChoice, by-shape, ice-colors, color-pair
order: 9
---
**Color ASCII** (an [Art style](help:renderStyle)) draws each character on black in one ink color. That color is the average of the cell's two pixels. There are no half-blocks, so the picture and your paint turn into ASCII glyphs.

## With a palette

With **CGA**, **VGA**, **Limited count**, or a **Custom color list**, the ink snaps to the closest [palette](help:quantize) color. Exports write each cell as shown. On **Full color**, the ink keeps the exact average color. [Flatten](help:flatten-layers) keeps the palette.

## Paint and your own glyphs

Paint on either half of a cell tints its ink. A faint stroke tints it faintly. Paint looks the same on every layer. Switching back to [ANSI](help:renderStyle) shows your paint as half-blocks again.

Cells with nothing to tint, like spaces or background-colored cells, pick ASCII glyphs from your set, paint and all. Glyphs with ink, including `█`, keep their shape and take the tint. Typed cells with a background keep it just like in ANSI. Paint recolors pinned glyphs without unpinning them.

## When it doesn't seem to work

Color ASCII picks glyphs **By intensity** or [By shape](help:by-shape) ([Choose characters](help:charChoice)), never Random or Best match. Monochrome ASCII has no color, so color steps in the [color pair](help:color-pair) do nothing there.
