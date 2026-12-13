---
title: Shape (VECTOR)
group: tools
summary: Drags out a rectangle, ellipse or polygon that stays a shape.
keywords: shape, rectangle, ellipse, polygon, sides, vector, plugin shapes
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/vector.md#shape-u
related: shapes, vselect, vector
order: 23
---
The **Shape** tool ([[U]]) on VECTOR drags from corner to corner to make a rectangle, an ellipse or a polygon. A plugin's shapes come after Polygon.

## Options

- **Rectangle**: hold [[Shift]] for a square. **Ellipse**: hold [[Shift]] for a circle.
- **Polygon**: set **Sides** (3 to 12) in the options row or with [[[]] and [[]]]; [[Shift]] makes a regular polygon.
- The shape is drawn as you drag and becomes a path when you let go, so its points can be edited. Each shape is one undo step.

## When it doesn't seem to work

- A click without a drag makes nothing.
- A drag inside the selected shape's box draws a new shape. To move a shape, use Vector select.
