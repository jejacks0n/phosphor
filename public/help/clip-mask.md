---
title: Clips and masks
group: vector
summary: A shape that shows the rest of its group only inside it.
keywords: clip, mask, make clip, release clip, clipping, group, svg
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/vector.md#clips
related: vector, vector-groups, svg-import, shape-actions
order: 6
---
A clip is a shape in a group that shows the rest of the group only inside it: a scene inside a circle, or stripes inside a star. Put the shape to clip with on top, select it with what it should clip, and choose **Make clip**: the button after **Ungroup** in the options row, or the right-click menu. The selection becomes a group named **Clip 1**, **Clip 2** and so on, with the top shape as its clip. **Make clip** has no key, and plain **Group** never makes a clip.

## What you see

- The clip draws nothing itself. What's in the group shows only inside it, on the canvas, in the cells, and in Bake, Flatten and exports. An open outline counts as closed.
- From outside, a click or a box takes the group where something of it shows, and the clip itself can't be clicked. Step into the group (double-click) and the clip has a dotted outline: select it to move, scale or reshape it.
- An art layer under a clip shows by whole cells, so a character is never cut. It keeps every cell, so moving the clip brings them back.

## Releasing

**Release clip** makes the clip an ordinary shape again, with its fill and outline; the group stays. The options row's button reads **Release clip** when everything selected is a clip or a clipped group.

## Masks

A mask in an imported SVG that only shows or hides comes in as clips ([importing SVG](help:svg-import)). One that fades, since a shape can't be partly see-through, doesn't.

## When it doesn't seem to work

- **Make clip** needs two or more shapes, all on one layer and at one level, and the top one must be a shape with outlines: not a group, an art layer or a guide.
- A clip stays with its group: Group, Make clip, Join, Add and Subtract don't take one, and it can't be made a guide.
