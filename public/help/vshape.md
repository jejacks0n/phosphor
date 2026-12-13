---
title: Shape (VECTOR)
group: tools
summary: Drags out a rectangle, ellipse, or polygon that stays a shape.
keywords: shape, rectangle, ellipse, polygon, sides, vector, plugin shapes
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/vector.md#shape-u
related: shapes, vselect, vector
order: 23
---
The {{vshape}} **Shape** tool ([[U]]) on [VECTOR](help:vector) drags corner to corner to draw shapes. Pick {{rect}} **Rectangle**, {{ellipse}} **Ellipse**, or {{polygon}} **Polygon**. [Plugin shapes](help:plugin-parts) show after Polygon.

## Options

Hold [[Shift]] while dragging for a square, circle, or regular polygon. For Polygon, set **Sides** (3 to 12) in the options row or press [[[]] and [[]]].

Shapes appear as you drag and turn into paths when you let go. Use [Node](help:vnode) to edit their points. Each new shape is one [undo](help:undo) step.

## When it doesn't seem to work

Clicking without dragging makes nothing. Dragging inside a selected shape's box draws a new shape; use [Vector select](help:vselect) to move shapes.
