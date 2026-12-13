---
title: How layers blend
group: layers
summary: The rules that make what you see match a merge, an export, and the Preview.
keywords: blend, blending, layers, paint, characters, merge, color ascii, preview, order
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#how-layers-blend
related: layers, layer-chars, merge-down, preview
order: 13
---
The same blending rules apply across every tool, view, and [art style](help:renderStyle). That keeps what you see on screen matching every merge, [export](help:export), and the [Preview](help:preview).

## Paint and characters

Paint works the same on any [layer](help:layers). A stroke converts over the picture, paint, and shapes below it, so moving a layer up or down with nothing between looks the same.

Cells you typed, pasted, or opened keep their characters. Paint tints them, [Blur](help:blur), [Dodge](help:dodge), and [Burn](help:burn) recolor them, and [Colors only](help:draw-with) tints them. Characters with nothing to tint, like spaces or cells using their own background color, let paint show through.

## Merging and Color ASCII

[Merge down](help:merge-down) keeps paint as paint so painting tools keep working on it. Where a cell would pick a different character in its new spot, the merge pins the character you saw. Soft edges aren't pinned, so they can shift by a character or color step.

In [Color ASCII](help:ascii-colors), the converter draws ink on black, though your own cells with a background show it and keep it when merged onto the [base](help:base-layer). The [Preview](help:preview) always shows a small copy of the ANSI view.

Different [layer characters](help:layer-chars) can leave a seam where a layer's cells meet the layer beneath.
