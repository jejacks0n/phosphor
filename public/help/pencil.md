---
title: Pencil
group: tools
summary: Paints the foreground color, or draws box-drawing lines.
keywords: pencil, draw, line, single line, double line, connect, half-block, draw with
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#draw-with
related: brush, eraser, shapes, draw-with
order: 2
---
The **Pencil** ([[P]]) paints the foreground color. In the ANSI view its **Draw with** menu chooses how: [[D]] picks the next one and [[Shift+D]] the one before.

## Draw with

- **Colors only** (the default) paints over each cell's own character, which shows through.
- **Half-block** turns each cell it paints into a ▄, and the paint colors its two halves, so you draw clean half-blocks.
- **Single line** and **Double line** draw box-drawing lines. With **Connect** on, a line joins the lines it crosses or meets, the ones you can see.

## When it doesn't seem to work

- A foreground color of None leaves nothing to paint. Choose a color first.
- You can't draw on a hidden layer: make the layer visible.
- Paint is off when the drawing's font has no lower half block. Give the font one on the Fonts page.
