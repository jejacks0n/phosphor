---
title: Swap cell FG/BG
group: tools
summary: Swaps a cell's foreground and background colors.
keywords: swap, flip, foreground, background, fg, bg, cell
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#swap-cell-fgbg
related: picker, text
order: 10
---
{{flip}} **Swap cell FG/BG** ([[F]], in the [ANSI](help:renderStyle) view) swaps a cell's foreground and background colors. It works on the selected [layer](help:layers).

## How it swaps

On a [drawing layer](help:drawing-layers), it swaps the cell's colors or paint. If the cell has neither, the swap writes paint onto that layer using the swapped colors shown there. On the [base layer](help:base-layer), it swaps the two halves of the cell's base colors.

In [Edit Mode](help:text), [[Alt+X]] ([[Option+X]] on a Mac) swaps the cell under the cursor as one [undo](help:undo) step.
