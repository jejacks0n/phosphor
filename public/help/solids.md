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
**Solids** adjusts how strongly a plain solid cell (one color, whatever the character) is preferred over a shaded block or a half-block. At 0%, every cell gets whatever matches best; higher values give more flat cells and cleaner color regions.

## When it doesn't seem to work

- It shows in ANSI with Best match or By shape. It isn't offered in the ASCII styles, where the background is always black.
- A cell whose character you typed or pinned keeps it.
