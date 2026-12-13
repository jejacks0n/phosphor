---
title: Pen
group: tools
summary: Draws custom paths and curves point by point on VECTOR.
keywords: pen, path, curve, point, bezier, vector, close
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/vector.md#pen-p
related: vnode, vselect, vshape
order: 22
---
The {{pen}} **Pen** ([[P]]) draws custom paths and curves point by point on the [VECTOR](help:vector) tab.

## Drawing paths

Click to place a corner point, or click and drag to make a smooth curve point. Hold [[Shift]] to align the next point horizontally, vertically, or at 45°. Press [[Backspace]] while drawing to remove the last point you placed.

With three or more points, click the starting point to close the shape. Press [[Enter]] or [[Escape]] to finish an open path, which has a [stroke](help:fill-stroke) and no fill. The finished shape stays selected, and the whole shape is one [undo](help:undo) step.
