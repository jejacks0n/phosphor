---
title: Vector select
group: tools
summary: Selects, moves, scales, and rotates vector shapes.
keywords: vector select, shapes, move, scale, rotate, group, box, delete, copy, paste
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/vector.md#vector-select-v
related: vnode, pen, vshape, vector, vector-menu
order: 20
---
{{vselect}} **Vector select** ([[V]]) selects, moves, scales, and rotates shapes on the [VECTOR](help:vector) tab.

## Selecting and editing

Click a shape, or a [group](help:vector-groups), to select it. [[Shift]]-click adds or removes shapes, and dragging a box over empty canvas selects every shape it touches. Click again in the same spot to select a shape hidden under the current one. Double-click a shape, or press [[A]], to edit its points with the [Node](help:vnode) tool.

## Moving, scaling, and rotating

Drag inside the selection box to move shapes, or use arrow keys to nudge by 1 pixel ([[Shift]] for 10, [[Alt]] for 0.1). Drag a corner or edge handle to scale, holding [[Shift]] to keep proportions. Drag the knob above the box to rotate.

Press [[Delete]] or [[Backspace]] to remove selected shapes. Copy, cut, and paste work with the usual keys. Each drag, nudge, delete, or selection change is one [undo](help:undo) step.
