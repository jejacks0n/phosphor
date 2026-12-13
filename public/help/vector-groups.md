---
title: Groups
group: vector
summary: Treat shapes as one, and step inside to work on what's in them.
keywords: group, ungroup, step into, step out, rename, nested, done, cmd+g
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/vector.md#groups
related: vector, vselect, clip-mask, shape-actions
order: 5
---
A group holds shapes, art layers and other groups, so you move them as one: a character's arm, and inside it the hand. Select what goes in it and press [[Cmd+G]] (**Group**), use the **Group** button in the options row, or choose **Group** in the right-click menu. **Ungroup** ([[Shift+Cmd+G]]) puts what's inside back a level up, looking as it did.

## Working with a group

- Clicking any shape in a group selects the whole group, with one box round it: move, scale and rotate it as one. A group with an art layer in it only moves, by whole cells.
- Delete, Copy, Cut, Paste and Duplicate take everything in it. A fill or outline color set with a group selected sets every shape in it.
- Forward and Back move a group past the shapes beside it, never taking anything out of it.
- A group is named **Group 1**, **Group 2** and so on.

## Stepping in and out

- **Step into group**: double-click (or double-tap) a group, or choose it in the right-click menu. A click then picks what's in it, and what you draw or paste goes into the group. A dashed frame marks it.
- **Step out**: [[Esc]] with nothing selected goes up one level. **Done** in the options row, or a click outside the frame, goes to the top.
- **Rename**: inside a group, double-click the name tag on its frame (tap it on a touch screen) and type.

## When it doesn't seem to work

- Everything in a group must be on one vector layer and at one level.
- One group alone can't be grouped, being a group already.
- A clip can't be grouped: it stays with its group, so release it first.
- A drawing holds up to 1,000 shapes and groups on a frame, and groups nest only so deep.
