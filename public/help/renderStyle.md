---
title: Art style
group: start
summary: ANSI, Color ASCII, or Monochrome ASCII: how the drawing shows its cells.
keywords: art style, ansi, ascii, color ascii, monochrome ascii, render style
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/characters.md#how-the-converter-picks-characters
related: charChoice, chars, quantize
order: 3
---
The **Art style** sets how your whole canvas draws cells. [ANSI](help:quantize) and ASCII styles each keep their own [character sets](help:chars).

## The three styles

**ANSI** sets colors for both a cell's glyph and its backdrop. **Color ASCII** draws colored glyphs on black. It blends the cell's two pixels and picks dense glyphs for rich shades. **Monochrome ASCII** uses one color and maps light to dark.

## Modes and paint

[Choose characters](help:charChoice) shows modes for the picked style. ANSI has **Random**, **Best match**, and **By shape**. Color ASCII has **By intensity** and **By shape**. Monochrome ASCII has **By brightness** and **By shape**.

ASCII styles have no [half-blocks](help:draw-with), so [paint](help:brush) draws with ASCII glyphs instead.
