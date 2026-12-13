---
title: Eyedropper
group: tools
summary: Picks colors from a cell or a pixel into your color pair.
keywords: eyedropper, picker, color, pick, fg, bg, from cell, from pixel
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#other-tools
related: flip
order: 9
---
The **Eyedropper** ([[I]]) picks colors from the art. Its **FG** and **BG** toggles choose what a pick sets.

## From Cell and From Pixel

- **From Cell** (the start): with both lit it sets both colors. [[Shift]]-click picks only the foreground, [[Alt]]-click only the background.
- **From Pixel**: picks the one color of the half-cell pixel under the pointer. One of **FG** and **BG** is lit at a time, and [[Shift]] picks into the other one.

## When it doesn't seem to work

- In Color ASCII, a cell the picture made is ink on black with no background of its own, so picking its background sets yours to None, not black. For a black background, choose black in the color picker.
