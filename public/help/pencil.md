---
title: Pencil
group: tools
summary: Paints the foreground color, or draws box-drawing lines.
keywords: pencil, draw, line, single line, double line, connect, half-block, draw with
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#draw-with
related: brush, eraser, shapes, draw-with
order: 2
---
The {{pencil}} **Pencil** ([[P]]) paints the foreground color from your [color pair](help:color-pair). In the [ANSI](help:renderStyle) view, its **Draw with** menu chooses how. Press [[D]] for the next choice and [[Shift+D]] for the one before ([Draw with](help:draw-with)).

## Draw with

- **Colors only** (the default) paints over each cell's own character, leaving the character visible.
- **Half-block** turns each cell into `▄` and colors its two halves, giving clean half-blocks.
- **Single line** and **Double line** draw box-drawing lines. With **Connect** on, lines join any visible lines they cross or meet.
- **Ink only** recolors the characters under the stroke.
- **Shade** steps cells through shade blocks (`░ ▒ ▓ █`).

## When it doesn't seem to work

- A foreground color of None leaves nothing to paint. Choose a color first in the [color picker](help:color-picker).
- You can't draw on a [hidden layer](help:layer-actions). Show the layer first.
- Paint turns off when the [font](help:fonts-page) has no lower half block (`▄`). Give the font one on the Fonts page.
