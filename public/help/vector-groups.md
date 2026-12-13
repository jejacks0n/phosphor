---
title: Groups
group: vector
summary: Treat shapes as one item, and step inside to edit what's in them.
keywords: group, ungroup, step into, step out, rename, nested, done, cmd+g
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/vector.md#groups
related: vector, vselect, clip-mask, shape-actions
order: 5
---
A group lets you move and edit multiple shapes, [art layers](help:art-layers), or other groups as one piece. Select the items and press [[Cmd+G]], click {{group}} **Group** in the options row, or pick **Group** in the [right-click menu](help:vector-menu). Click {{ungroup}} **Ungroup** ([[Shift+Cmd+G]]) to move items back up one level without changing how they look.

## Working with a group

Clicking any shape in a group selects the whole group inside one box. You can move, scale, and rotate it together, though a group holding an art layer only moves by whole cells.

Delete, Copy, Cut, Paste, and Duplicate apply to everything inside. Changing [Fill or Stroke](help:fill-stroke) updates every shape in the group. **Forward** and **Back** move a group past nearby shapes without unpacking it. Groups are named **Group 1**, **Group 2**, and so on.

## Stepping in, out, and renaming

Double-click (or double-tap) a group, or pick **Step into group** in the right-click menu, to edit inside it. A dashed frame marks the group, and new shapes or pastes land inside it.

Press [[Escape]] with nothing selected to step up one level. Click **Done** in the options row or click outside the frame to jump back to the top. Inside a group, double-click its name tag (tap on a touch screen) to rename it.

## When it doesn't seem to work

- Every item in a group must sit on the same [vector layer](help:vector-layers) and level.
- One group by itself can't be grouped again.
- A [clip](help:clip-mask) stays attached to its group, so release the clip before grouping.
- A drawing holds up to 1,000 shapes and groups per frame, with a limit on nesting depth.
