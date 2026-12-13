---
title: Shape actions
group: vector
summary: Stacking, grouping, joining, adding and subtracting shapes from the options row.
keywords: forward, back, to front, to back, duplicate, join, separate, add, subtract, boolean, compound, delete, copy, paste, edit art
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/vector.md#shape-actions-and-boolean-operations
related: vector, vselect, vnode
order: 4
---
With Vector select and shapes selected, VECTOR's options row has buttons for what you can do to them. Each is an icon, named when you point at it, and each change is one undo step. **Copy**, **Cut** and **Paste** come first. Where the row is tight, the buttons that don't fit are under **⋯**.

## Stacking

**Forward** and **Back** move the selected shapes just above or below the nearest shape they overlap on their own vector layer. **To front**, **To back** and **Duplicate** are in the command list and the right-click menu.

## Combining shapes

- **Join** makes one compound shape of two or more: the bottom one's colors and place, and every outline of the rest. An outline inside another becomes a hole, so two circles make a ring.
- **Separate** splits a compound shape into shapes of their own again.
- **Add** merges closed shapes into one outline covering their combined area.
- **Subtract** cuts the upper closed shapes out of the bottom one.

Add and Subtract keep the bottom shape's colors and outline, and curves stay curves. The first one you use takes a moment to load. A combined shape can't have more than 500 points.

## Other buttons

**Group**, **Ungroup** and **Make clip** are in [groups](help:vector-groups) and [clips](help:clip-mask). **Delete** removes the shapes, or a selected gradient stop. **Edit art** steps into a selected art layer.

## When it doesn't seem to work

A button that can't run is dimmed, and its tooltip says why (on a phone, tap it).
- **Select two or more shapes** for Join, Add and Subtract.
- They combine shapes, not groups or art layers: step into the group to combine its shapes. They don't take a clip either: release it first.
- Add and Subtract need closed shapes.
- Separate is off for a clip and for a shape that isn't compound.
