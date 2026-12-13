---
title: Vector shapes
group: vector
summary: Draw shapes that stay editable and convert into characters as you work.
keywords: vector, shapes, paths, groups, clips, art layer, boolean, join, add, subtract, svg
video: walkthrough@6:22
chapter: Shapes that stay shapes
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/vector.md#how-vector-shapes-work
related: vector-layers, vselect, vnode, pen, vshape
order: 2
---
The **VECTOR** tab lets you draw shapes, curves and paths over your artwork. They stay editable, and Phosphor converts them into characters and colors as you work. The tab shows while a vector layer is picked.

## What you can do

- Draw with the [Pen](help:pen) and [Shape](help:vshape) tools; move, scale and rotate with [Vector select](help:vselect); edit points with [Node](help:vnode).
- Set [fill and stroke](help:fill-stroke): colors, gradients and the outline.
- Use the [shape actions](help:shape-actions): stacking, **Join**, **Add** and **Subtract**.
- Put shapes in [groups](help:vector-groups), and give a group a [clip](help:clip-mask).
- Attach a shape to a line with [Follow a path](help:follow-path) in an animation.
- Bring in an `.svg` file as shapes: [importing SVG](help:svg-import).
- Find every command in [the right-click menu](help:vector-menu).
- An **art layer** keeps hand-drawn cells exactly, as a shape on a vector layer: make one from a selection with **Make art layer**.

## Saved and exported

Shapes are saved as shapes in a `.pho` file. Exports have the shapes' converted cells.

## When it doesn't seem to work

- Merge down and Bake press shapes into the layer under them; Flatten turns them into cells.
- In a room, one person at a time draws inside an art layer.
