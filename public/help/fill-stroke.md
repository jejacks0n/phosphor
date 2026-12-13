---
title: Fill and stroke
group: vector
summary: The colors, gradients and outline settings of a shape.
keywords: fill, stroke, outline, color, gradient, linear, radial, width, cap, join, miter, align, none
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/vector.md#fill-and-stroke
related: vector, vselect, vnode, pen, vshape, color-picker
order: 3
---
On VECTOR, the color pair at the start of the tool row holds the shape's **Fill** (the front chip) and **Stroke** (the back chip). Click a chip, or press [[Alt+F]] for Fill and [[Alt+B]] for Stroke, to open the color box and pick a color. **None** makes the fill or the stroke transparent. **Swap** (or [[X]]) swaps each selected shape's fill and stroke.

## Which shapes change

- With shapes selected, a color picked goes to every one of them, as one undo step. The chips show the first one's colors.
- A shape the Pen or Shape tool just drew is selected, so a change goes to it, and the next shape gets it too.
- With nothing selected, the chips set what the next shape gets. Until you change them, a new shape is filled with the foreground color and has no outline.

## Gradients

With shapes selected, **Solid**, **Linear** and **Radial** in the color box change either side. Linear is bands across the shape's box; Radial is rings from its middle out. Picking any color makes it **Solid** again. With nothing selected they're off, since a new shape always starts with single colors. Drag a gradient's ends and stops with Vector select, Shape or Node.

## The outline

On the **Stroke** side the color box also sets **Stroke width**, **Align** (**Inside**, **Center** or **Outside**; **Left**, **Center** or **Right** of the way an open path was drawn), **Cap**, **Join** and **Miter**. New shapes start with round caps and joins, a centered stroke and a miter limit of 4. **Miter** works only while **Join** is Miter.

## When it doesn't seem to work

- **Solid**, **Linear** and **Radial** are off with no shape selected.
- ANSI's colors are left as they were: Fill and Stroke are VECTOR's.
