---
title: Art style
group: start
summary: ANSI, Color ASCII or Monochrome ASCII: how the drawing shows its cells.
keywords: art style, ansi, ascii, color ascii, monochrome ascii, render style
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/characters.md#how-the-converter-picks-characters
related: charChoice, chars, quantize
order: 3
---
The **Art style** belongs to the whole drawing. ANSI and the ASCII styles keep separate character sets.

## The three styles

- **ANSI** sets colors for both a character and its background.
- **Color ASCII** draws each character on black in one ink, the average of the cell's two pixels, using denser shapes for stronger colors.
- **Monochrome ASCII** uses one color and maps brightness from light to dark.

## What each offers

**Choose characters** has different modes in each style: Random, Best match and By shape in ANSI; By intensity and By shape in Color ASCII; By brightness and By shape in Monochrome ASCII.

In the ASCII styles there are no half-blocks, so paint becomes your ASCII characters.
