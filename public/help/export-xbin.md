---
title: XBin and BinaryText
group: files
summary: Export .xb (art, font, and 16 colors) or .bin (CP437 cells in CGA colors).
keywords: xbin, xb, binarytext, bin, 16colo.rs, cga, export, font, blink
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/characters.md#saving-xb
related: export, export-ansi, sauce, palettes, ice-colors, export-refused
order: 5
---
These two classic DOS art formats work in 16colo.rs and retro viewers. Both require a 16-color drawing.

## XBin (.xb)

XBin packs the art, font, and palette into one file. It uses your drawing's [bitmap font](help:fonts-page), or IBM VGA 8×16 if it has none. Cells where foreground and background match export as spaces.

XBin unlocks when [Color palette](help:quantize) is CGA, [Limited count](help:colorCount) of 16 or fewer, or a [Custom color list](help:custom-colors) of up to 16 colors. **Include SAUCE** is optional, and its [SAUCE](help:sauce) record skips the font name because the font is inside the file.

## BinaryText (.bin)

BinaryText stores one character byte and one color byte per cell with no header or escape codes. It supports only the 16 CGA colors, so Color palette must be CGA.

BinaryText always includes a SAUCE record to store width (**Include SAUCE** stays locked on). Drawings need an even width, so an odd column count adds a blank column on the right (the dialog warns first). Missing CP437 characters become lookalikes or `?`, listed in the dialog.

## Blink and palette rules

With [iCE colors](help:ice-colors) off, bright backgrounds export as blink just like in the [ANSI](help:renderStyle) view. With it on, they export as bright backgrounds. With any larger palette, **Export** stays off and tells you which palette to pick ([When Export refuses](help:export-refused)).
