---
title: Shapes
group: tools
summary: Draws rectangles, ellipses, and lines in cells.
keywords: shapes, rectangle, ellipse, line, draw with, character, connect, anti-aliased, half-column
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#other-tools
related: pencil, vshape, draw-with
order: 11
---
{{shapes}} **Shapes** ([[U]]) draws {{rect}} **Rectangle**, {{ellipse}} **Ellipse**, and {{line}} **Line** shapes. The outline uses your foreground color, and the inside uses your background color from the [color pair](help:color-pair). Set the background to None for an outline only, or set the foreground to None for a fill alone. Press [[U]] again to step from Rectangle to Ellipse to Line.

## Draw with

In the [ANSI](help:renderStyle) view, [Draw with](help:draw-with) picks how shapes appear:

- **Single line** and **Double line** draw box-drawing frames. With **Connect** on, boxes join any lines they cross or meet.
- **Half-block** and **Full-block** paint over cells at half-cell or whole-cell detail. **Write block glyphs** (off by default) writes real `▄` or `█` characters instead.
- **Character** draws the shape with your chosen character in the foreground color. Turn on **Fill** to fill the inside with that character too.

**Anti-aliased** and **Half-column detail** smooth lines and ellipses in block styles.

## When it doesn't seem to work

With both colors set to None, there's nothing to draw with. If you want shapes you can edit later, use the [Shape tool](help:vshape) on the [VECTOR](help:vector) tab.
