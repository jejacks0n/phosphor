---
title: When a fill spreads too far, or not far enough
group: why
summary: What the Paint Bucket goes by, and why it stops at a line, leaks past one, or fills something else too.
keywords: bucket, fill, leak, spreads, stops, wall, tolerance, contiguous, feather, all layers, selection, art layer
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#other-tools
related: bucket, gradient, wand, preview, layers
order: 3
---
The **Paint Bucket** fills what you see, so it goes by the picture as it looks, not by the layers' cells. Four things decide how far it goes.

## It spreads further than expected

- **Tolerance** is how different a color may be from the one you clicked and still be filled. Lower it to stop at faint edges.
- **Contiguous** off fills every match across the canvas, not only what touches the click.
- **All layers** on (the start) goes by every layer that shows together, so a fill can cross what is drawn on another layer. Turn it off to go by the selected layer alone.
- A box of solid blocks or colored spaces isn't a wall: it stops a fill only by its color. With **All layers** on, a box close in color to what's inside lets the fill out, so lower **Tolerance**, or turn **All layers** off to fill by the selected layer's own pixels.

## It stops sooner than expected

- Text and lines on the selected layer are walls: the fill goes around them and never covers them.
- With a selection, the fill stays inside it, and a click outside fills nothing.
- Started inside an art layer's drawing, a fill stays in that drawing.
- A foreground color of None leaves nothing to paint.

## It fills too much or too little of the color

- **Feather** softens the edge of the fill.
- In the ANSI view, **Fill** set to **Cells** matches whole cells by what **Match** says (**FG**, **BG**, **Char**) and fills text and lines too.
- The **Preview**'s **Pixels** box shows the drawing as a fill reads it, so you can see where a color really changes.

## When it doesn't seem to work

- A fill that takes a while says "Filling…", and a click while it does fills nothing more.
- You can't fill on a hidden layer.
