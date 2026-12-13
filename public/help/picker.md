---
title: Eyedropper
group: tools
summary: Picks colors from a cell or pixel into your color pair.
keywords: eyedropper, picker, color, pick, fg, bg, from cell, from pixel, fill, stroke
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#other-tools
related: flip, color-pair
order: 9
---
The {{picker}} **Eyedropper** ([[I]]) picks colors from the art into your [color pair](help:color-pair). Its **FG** and **BG** toggles choose which slot a click sets.

## From Cell and From Pixel

**From Cell** (the default) picks both colors when both toggles are lit. [[Shift]]-click picks only the foreground, and [[Alt]]-click picks only the background.

**From Pixel** picks the single color of the half-cell pixel under your pointer. Only **FG** or **BG** is lit at a time, and [[Shift]]-click picks into the other slot.

## In VECTOR

On the [VECTOR](help:vector) tab, **Fill** and **Stroke** replace **FG** and **BG**. Click a shape to set its chosen color, or hold [[Shift]] to set the other one.

## When it doesn't seem to work

In [Color ASCII](help:ascii-colors), picture cells draw ink on black with no background of their own. Picking a cell's background sets yours to None, not black. Choose black in the [color picker](help:color-picker) if you want a black background.
