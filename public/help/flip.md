---
title: Swap cell FG/BG
group: tools
summary: Swaps a cell's foreground and background colors.
keywords: swap, flip, foreground, background, fg, bg, cell
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#swap-cell-fgbg
related: picker, text
order: 10
---
**Swap cell FG/BG** ([[F]], in the ANSI view) swaps a cell's two colors. It acts on the selected layer.

## What it swaps

- On a drawing layer it swaps a cell's colors or the paint there. On a cell with neither, the swap goes on that layer as paint, the colors it showed swapped.
- On the base it swaps the two halves of each cell's base colors.
- In Edit Mode, [[Alt+X]] ([[Option+X]] on a Mac) does the same to the cell under the cursor, as one undo step.
