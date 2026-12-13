---
title: How layers blend
group: layers
summary: The rules that make what you see while drawing match a merge, an export and the Preview.
keywords: blend, blending, layers, paint, characters, merge, color ascii, preview, order
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#how-layers-blend
related: layers, layer-chars, merge-down, preview
order: 13
---
A few rules hold across every tool, view and art style, so what you see while you draw is what a merge, an export and the [Preview](help:preview) give you.

- **Paint is paint on any layer.** A stroke converts over what's under it (the picture, and the paint and shapes of the layers below) the same way whichever layer it's on. A layer moved up or down, with nothing between it and where it was, looks the same.
- **Your characters stay yours.** A cell you typed, pasted or opened from a file keeps its character: paint over it tints it, Blur, Dodge and Burn recolor it, **Colors only** tints it. A character with nothing to tint (a space, or one drawn in its own background color) lets the paint show.
- **Merging changes nothing.** [Merge down](help:merge-down) keeps paint as paint, so the paint tools keep working on it. Where the converter would have to pick a cell differently in its new place, the merge pins the cell as it showed. A soft edge isn't pinned, so it can come out a character or a color step different.
- **Color ASCII is ANSI in spirit.** The converter's cells are ink on black, but a cell of yours with a background shows it, and keeps it when merged onto the base.
- **The Preview is the ANSI view, small.**

Each layer's own character settings can make a seam where its cells meet the ones under it: see [Layer characters](help:layer-chars).
