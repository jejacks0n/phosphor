---
title: Fill and stroke
group: vector
summary: The colors, gradients, and outline settings of a shape.
keywords: fill, stroke, outline, color, gradient, linear, radial, width, cap, join, miter, align, none
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/vector.md#fill-and-stroke
related: vector, vselect, vnode, pen, vshape, color-picker
order: 3
---
On [VECTOR](help:vector), the [color pair](help:color-pair) holds **Fill** (front chip) and **Stroke** (back chip). Click a chip, or press [[Alt+F]] for Fill and [[Alt+B]] for Stroke, to open [The color picker](help:color-picker). Pick **None** for a clear fill or stroke. Click {{swap}} **Swap** (or press [[X]]) to swap fill and stroke on selected shapes.

## Which shapes change

When shapes are selected, picking a color changes all of them in one [undo](help:undo) step. The chips show the first shape's colors. A shape you just drew with [Pen](help:pen) or [Shape](help:vshape) stays selected, so color changes update it and carry to your next shape.

With nothing selected, the chips set the defaults for the next shape. New shapes start filled with your foreground color and no outline.

## Gradients

With shapes selected, pick **Solid**, **Linear**, or **Radial** in the color box. **Linear** blends across the shape's box, and **Radial** blends out from the middle. Picking a single color makes it **Solid** again. Drag gradient handles and stops with [Vector select](help:vselect), Shape, or [Node](help:vnode).

## The outline

On **Stroke**, the color box also sets **Stroke width**, **Align** (**Inside**, **Center**, or **Outside**; **Left**, **Center**, or **Right** on open paths), **Cap**, **Join**, and **Miter**. New shapes start with round caps and joins, centered stroke, and a miter limit of 4. **Miter** applies only when **Join** is Miter.

## When it doesn't seem to work

**Solid**, **Linear**, and **Radial** turn off when no shape is selected, because new shapes always start solid. Fill and Stroke belong to VECTOR alone and leave your [ANSI](help:renderStyle) colors untouched.
