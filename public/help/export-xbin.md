---
title: XBin and BinaryText
group: files
summary: Export as .xb (art, font and 16 colors in one file) or .bin (cells in CP437 and CGA colors).
keywords: xbin, xb, binarytext, bin, 16colo.rs, cga, export, font, blink
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/characters.md#saving-xb
related: export, export-ansi, sauce, palettes, ice-colors, export-refused
order: 5
---
Two formats from the DOS art scene, which 16colo.rs and other viewers read. Both need a 16-color drawing.

## XBin (`.xb`)

The art with its own font and palette inside the file. The font is the drawing's bitmap font, or IBM VGA 8×16 when it has none. A cell whose foreground and background are the same color is written as a space.

It's offered when the **Color palette** is CGA, **Limited count** of 16 or fewer, or a **Custom** list of up to 16 colors. SAUCE is optional (**Include SAUCE**), and its record names no font, since the font is in the file.

## BinaryText (`.bin`)

A character byte and a color byte for each cell, with no codes and no header. It holds the 16 CGA colors, so it's offered when the **Color palette** is CGA.

- It always has a [SAUCE](help:sauce) record, since the width is only there: **Include SAUCE** is checked and can't be unchecked.
- The width is even, so a drawing an odd number of columns wide gets a blank column at the right. The dialog says so first.
- It's CP437: a character it lacks becomes its closest lookalike or `?`, and the dialog lists each one.

## Blink

With [iCE colors](help:ice-colors) off, bright backgrounds are written as blink, as they show in the ANSI view. With it on, the file says they're bright.

## When it doesn't seem to work

- **Export** is off with another palette, and the dialog says what to pick: for XBin, CGA, Limited count of 16 or fewer, or a Custom list of up to 16; for BinaryText, CGA.
