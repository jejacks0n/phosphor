---
title: I moved a slider and nothing changed
group: why
summary: What "No visible change · Why?" means, and the reasons a move can show nothing.
keywords: no visible change, why, slider, nothing happened, covered, hidden, pinned
related: sliders, paint-hidden, edgeThickness, colorizeStrength, threshold, dither
order: 1
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#the-sliders-and-undo
---
When you drag a [slider](help:sliders) and the screen doesn't change, a note appears under it: **No visible change · Why?** Click **Why?** to open that slider's help with the exact reason at the top. The note clears on your next edit, and only the last edit keeps one.

## Hidden or covered base layer

Sometimes the [base layer](help:base-layer) changed, but you can't see it. Turning off its {{eye}} eye hides the base completely. A [layer above](help:slider-covered) can also cover those cells, and the note names that layer and how many cells it hides.

## Pinned glyphs and linked sliders

[Pinned characters](help:base-layer) on the base lock their glyphs, so the converter won't swap them. Some sliders wait on another setting too. [Edge thickness](help:edgeThickness) needs [Edges](help:edges) above 0, [Colorize](help:colorizeStrength) needs Strength above 0, [Threshold](help:threshold) colors need Threshold above 0, and [Dither style](help:ditherStyle) needs [Dither](help:dither) above 0.

## Same result on every cell

The slider changed the underlying image, yet every cell still picked the same glyph and colors. When Phosphor can't verify why nothing changed from cell data, it stays quiet. See [How the sliders work together](help:sliders) to check which controls affect each layer.
