---
title: Shape actions
group: vector
summary: Stacking, grouping, joining, adding, and subtracting shapes from the options row.
keywords: forward, back, to front, to back, duplicate, join, separate, add, subtract, boolean, compound, delete, copy, paste, edit art
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/vector.md#shape-actions-and-boolean-operations
related: vector, vselect, vnode
order: 4
---
With [Vector select](help:vselect) and shapes selected, the [VECTOR](help:vector) options row shows icon buttons. Hover any button for its name, and each action is one [undo](help:undo) step. {{copy}} **Copy**, {{cut}} **Cut**, and {{paste}} **Paste** sit first. On narrow rows, extra buttons move under {{more}}.

## Stacking

{{forward}} **Forward** and {{backward}} **Back** move selected shapes right above or below the nearest overlapping shape on their vector layer. **To front**, **To back**, and **Duplicate** sit in the [command list](help:command-list) and the [right-click menu](help:vector-menu).

## Combining shapes

- {{join}} **Join** combines two or more shapes into one compound shape using the bottom shape's colors and place. An inner path cuts a hole, so two circles make a ring.
- {{separate}} **Separate** splits a compound shape back into separate shapes.
- {{add}} **Add** merges closed shapes into one outline covering their full area.
- {{subtract}} **Subtract** cuts upper closed shapes out of the bottom shape.

Add and Subtract keep the bottom shape's colors and outline, and keep curves smooth. The first boolean edit takes a moment to load. Combined shapes hold up to 500 points.

## Other buttons

{{group}} **Group**, {{ungroup}} **Ungroup**, and {{clip}} **Make clip** are covered in [Groups](help:vector-groups) and [Clips and masks](help:clip-mask). {{trash}} **Delete** removes selected shapes or a selected gradient stop. **Edit art** steps into a selected [art layer](help:art-layers).

## When it doesn't seem to work

Dimmed buttons explain why in their tooltip (on a [phone](help:phone), tap them).

- Join, Add, and Subtract say **Select two or more shapes** when fewer are picked.
- You can't combine [groups](help:vector-groups), art layers, or [clips](help:clip-mask). Step into a group to combine its shapes, or release a clip first.
- Add and Subtract need closed shapes.
- Separate turns off for clips and shapes that aren't compound.
