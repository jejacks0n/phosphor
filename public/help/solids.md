---
title: Solids
group: sliders
summary: How often plain solid cells win over shaded blocks and half-blocks.
keywords: solids, solid, blocks, best match, by shape
related: by-shape, patternLight, charChoice
order: 21
video: walkthrough@10:54
chapter: By shape, High-res, and Solids
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/characters.md#tuning-best-match-and-by-shape
---
**Solids** sets how strongly plain solid cells win over shaded blocks (`░ ▒ ▓`) and half-blocks (`▄`). At 0%, every cell picks the closest match. Higher values create flatter regions with cleaner color blocks.

## When it doesn't seem to work

Solids shows only in [ANSI](help:renderStyle) mode with **Best match** or [By shape](help:by-shape) ([Choose characters](help:charChoice)). It hides in ASCII styles because their background is always black. Cells you typed or pinned keep their characters.
