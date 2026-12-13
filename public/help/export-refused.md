---
title: When Export refuses
group: why
summary: Export is off because the format can't hold the drawing's colors, and the note says which palette to pick.
keywords: export, refused, disabled, palette, xbin, binarytext, cga, vga, plugin format, 16 colors, notes
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/plugins.md#claiming-a-file
related: export, export-xbin, palettes, plugins
order: 1
---
In the [Export](help:export) box, a note above the buttons tells you why **Export** is off. The format can't fit your [Color palette](help:palettes). The note tells you which palette to pick.

## What each format holds

[XBin](help:export-xbin) holds up to 16 colors. Pick **CGA**, **Limited count** set to 16 or less, or a **Custom** list of up to 16. **BinaryText** holds only the 16 **CGA** colors.

A [plugin](help:plugins) format names what fits: 16 **CGA** colors ("pick CGA as the Color palette") or 256 **VGA** colors ("pick VGA or CGA as the Color palette"). Formats with no limit never block. Switch **Color palette** on the left, then export again. Refusing does nothing to your art.

## Other notes and grayed buttons

Other notes let you still export. They warn when blinks go steady, plain text drops colors, an inactive filter is skipped, or a solver uses [By shape](help:by-shape). Plugin formats can add up to four notes too.

This check reads your **Color palette** setting, not which shades are on screen. If **Export** is still off with no note, make sure **File name** isn't blank and wait for any active export.
