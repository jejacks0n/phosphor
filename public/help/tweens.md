---
title: Tweens
group: animation
summary: On VECTOR, a shape moves between its keys and the frames in between are worked out for you.
keywords: tween, keys, keyframe, easing, motion, ease in, ease out, elastic, linear, keys panel, key frame
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/animation.md#tweens
related: animation, vector, frame-kinds, vselect, vnode
order: 5
---
On the **VECTOR** tab, a tween moves a shape from one of its keys to the next, so you don't draw the frames between. It works out movement, scaling, rotation and color changes.

A key sets one part of a shape on one frame. Changing a shape on a Blank frame keys only the parts you changed. A shape's first frame keys every part.

**Example**: place a ball on frame 1, add Blank frames, and move it down on frame 7. Select it, click its Transform key on frame 1 in the **Keys** panel, and choose an easing: frames 2 to 6 now show it on its way down.

## The Keys panel

With Animate on, **Keys** on the bar opens and folds the panel over the bar, its frames lined up with the scrubber's. It shows the selected shape, or says "Select a shape to view its keyframes." Each part that changes is a row with a diamond for each key. Click a diamond to select it and show its frame, drag it to move the key, and use **+ Add key** for a part with no row. Delete or Backspace removes selected keys, and every change is an undo step.

## Easings

The easing menu sets how a part moves from a key to its next: **No tween** (stays, then jumps), **Linear**, **Ease in**, **Ease out**, **Ease in and out** and **Elastic** (springs past the next key and back).

## Motion

The menu beside the easing sets how a move goes: **Smoothly**, **By half cells** or **By whole cells**, for a steadier terminal look. It's on only while an eased Transform key is selected, and only the move snaps.

## What tweens, and where

- Position, size, rotation, colors, gradients of the same kind, stroke width, Start, End and Along tween smoothly. What can't go part way, like a different number of points, changes half way.
- Tweens run only across Blank frames that don't change the shape. A Duplicate or a Wipe ends one.
- Change a key frame and the frames between follow.
