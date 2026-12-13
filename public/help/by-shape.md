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
**Best match**, **By shape** and **Random** are the ANSI ways to pick characters (the ASCII styles have By shape too).

## Best match

For each cell, finds the character and the foreground and background colors that come closest to the picture, with both colors taken from the palette. With **Blocks & shades** and the CGA or VGA palette it draws gradients with shades of the palette's colors. Without a palette it mostly gives `▄` or solid cells.

## By shape

Samples each cell on a finer grid of 4 × 8 points and compares it with the shape of each character in your set; the closest wins. In ANSI it picks the character and both colors; in Color ASCII, the character and its ink on black; in Monochrome ASCII, the character alone.

## Random

Picks characters at random, using the [Character seed](help:seed).

## When it doesn't seem to work

- Best match and By shape ignore repeated characters in your set.
- [Solids](help:solids) and [Pattern light](help:patternLight) tune them, and only show where they apply.
- Characters are measured in IBM VGA whichever font you view in, so the font never changes which are chosen (unless the drawing has its own bitmap font).
