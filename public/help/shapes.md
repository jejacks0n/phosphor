---
title: Shapes
group: tools
summary: Draws rectangles, ellipses and lines in cells.
keywords: shapes, rectangle, ellipse, line, draw with, character, connect, anti-aliased, half-column
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#other-tools
related: pencil, vshape, draw-with
order: 11
---
**Shapes** ([[U]]) draws a **Rectangle**, **Ellipse** or **Line**. The outline is the foreground color and the inside the background color. Set the background to None for an outline only, or the foreground for the fill alone. The tool's key steps from Rectangle to Ellipse to Line.

## Draw with

In the ANSI view, **Draw with** chooses how:

- **Single line** and **Double line** draw box-drawing frames. With **Connect** on, a box joins the lines it crosses or meets.
- **Half-block** and **Full-block** paint over the cells at half-cell or whole-cell detail. **Write block glyphs** (off to start) writes real ▄ or █ characters instead.
- **Character** draws the shape as a character in the foreground color. **Fill** fills the inside with it too.

**Anti-aliased** and **Half-column detail** refine lines and ellipses in the block styles.

## When it doesn't seem to work

- With both colors None, there's nothing to draw with.
- Shapes you can edit afterward are VECTOR's: see Shape (VECTOR).
