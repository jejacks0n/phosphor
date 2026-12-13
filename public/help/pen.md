---
title: Pen
group: tools
summary: Draws custom paths and curves point by point on VECTOR.
keywords: pen, path, curve, point, bezier, vector, close
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/vector.md#pen-p
related: vnode, vselect, vshape
order: 22
---
The **Pen** ([[P]]) draws custom paths and curves point by point on the VECTOR tab.

## Drawing

- Click to place a corner point. Click and drag to make a smooth point.
- Hold [[Shift]] to keep the next point straight across, straight up and down, or at 45°.
- Click the starting point (with three or more points) to close the shape.
- [[Enter]] or [[Esc]] finishes without closing: an open curve has no fill and is stroked.
- [[Backspace]] removes the previous point while you draw.

A finished shape is selected, and the whole shape is one undo step.
