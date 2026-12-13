---
title: By shape
group: characters
summary: Matches each character's outline to the picture's detail.
keywords: by shape, best match, random, shape, outlines
related: charChoice, chars, solids, patternLight, dither
order: 3
video: walkthrough@10:54
chapter: By shape, High-res, and Solids
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/characters.md#how-the-converter-picks-characters
---
**Best match**, **By shape**, and **Random** are the ANSI ways to pick characters ([Choose characters](help:charChoice)). The ASCII styles offer **By shape** too.

## Best match

Best match finds the character and two [palette](help:quantize) colors closest to each cell. With **Blocks & shades** and the CGA or VGA palette, it builds smooth gradients from palette shades. Without a palette, it mostly uses `▄` or solid cells.

## By shape

By shape samples each cell on a finer 4 × 8 grid and compares it to each shape in your [Characters](help:chars) set. The closest shape wins. In ANSI, it picks the character and both colors. In [Color ASCII](help:ascii-colors), it picks the character and ink color on black. In Monochrome ASCII, it picks the character alone.

## Random

Random picks characters at random using the [Character seed](help:seed).

## When it doesn't seem to work

- Best match and By shape ignore repeated characters in your set.
- [Solids](help:solids) and [Pattern light](help:patternLight) tune those modes and appear only where they apply.
- Characters are measured in IBM VGA even when you view another font, unless the drawing carries its own [bitmap font](help:fonts-page).
