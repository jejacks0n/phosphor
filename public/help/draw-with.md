---
title: Draw with
group: tools
summary: What the Pencil, Brush, Shapes and Paint Bucket put into the cells they draw on.
keywords: draw with, colors only, half-block, single line, double line, ink only, shade, full-block, character, cells, fill, next, previous, d key
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#draw-with
related: pencil, brush, shapes, bucket
order: 21
---
In the ANSI view, the Pencil, Brush and Shapes have a **Draw with** menu in their options row (the Paint Bucket's is called **Fill**). [[D]] chooses the next entry and [[Shift+D]] the one before, with the tool chosen. It's also in the command list.

## The entries

- **Colors only** (the start): paints over each cell's own character, which shows through.
- **Half-block** (Pencil, Brush, Shapes): each cell becomes a ▄, and the paint colors its two halves, so you draw clean half-blocks.
- **Single line** and **Double line** (Pencil, Shapes): box-drawing lines, drawn from cell to cell, in your foreground color. With **Connect** on (Pencil), a line joins the ones it crosses. A bitmap font with line styles of its own adds them.
- **Ink only** (Pencil, Brush): recolors characters and nothing else. Each cell it crosses that shows a character takes your foreground; spaces and the rest are left alone. Not offered in Monochrome ASCII.
- **Shade** (Pencil, Brush): each pass steps a cell one shade further, `░`, `▒`, `▓`, `█`. **Lighter** and **Darker** in the row step the other way.
- **Full-block** and **Character** (Shapes): fill with the whole block, or with a character you pick.
- **Cells** (Paint Bucket's **Fill**): fills whole cells, with your colors and character, in place of the color you see.

## When it doesn't seem to work

- Shade is off when the drawing's font is missing one of the shade blocks; it says which. Give the font one on the Fonts page.
- With **Shade** or **Ink only**, a cell takes a whole step or none, so Opacity, Flow, Hardness and Build up aren't shown.
- Without iCE colors, a shade on a bright background blinks; see [iCE colors](help:ice-colors).
