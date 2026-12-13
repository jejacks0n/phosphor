---
title: Color ASCII
group: colors
summary: How Color ASCII draws ink, how a palette changes it, and how paint behaves in it.
keywords: color ascii, ink, palette, snap, ascii colors, ink on black, art style
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/characters.md#how-the-converter-picks-characters
related: quantize, charChoice, by-shape, ice-colors, color-pair
order: 9
---
**Color ASCII** (an **Art style**) draws each character on black in a single ink: the average of the cell's two pixels. It has no half-blocks, so the picture and your paint become your ASCII characters.

## With a palette

With **CGA**, **VGA**, **Limited count** or a **Custom color list**, the ink is the palette color nearest that average, so the art shows only the palette's colors and an export writes each cell as it shows. On **Full color** the ink is the average itself. Flatten keeps the palette.

## Paint

- Paint on either half of a cell tints the ink. A faint stroke changes it only faintly.
- A character with nothing to show paint through (a space, or one in its own background color) is drawn from your ASCII characters, paint and all. A character with ink, `█` included, keeps it and is tinted.
- The same paint looks the same on any layer.
- Switching to ANSI shows the paint as half-blocks again.

## Your own characters

A character you typed with a background keeps that background in Color ASCII, as in ANSI, and the paint recolors a pinned character without unpinning it.

## When it doesn't seem to work

- Color ASCII picks characters **By intensity** or **By shape**, not Random or Best match.
- Monochrome ASCII has no colors at all, so the color steps do nothing there.
