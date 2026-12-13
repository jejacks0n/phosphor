---
title: Tweens
group: animation
summary: On VECTOR, move and recolor shapes between keys.
keywords: tween, keys, keyframe, easing, motion, ease in, ease out, elastic, linear, keys panel, key frame
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/animation.md#tweens
related: animation, vector, frame-kinds, vselect, vnode
order: 5
---
On [VECTOR](help:vector), a tween moves a shape from one key to the next. That saves you from drawing the frames in between. Tweens animate moves, scale, rotation, and colors.

A key sets one part of a shape on one frame. Editing a shape on a Blank frame keys only what changed. A shape's first frame keys every part. For example, place a ball on frame 1, add Blank frames, and move it down on frame 7. Click the ball, pick its Transform key on frame 1 in **Keys**, and pick an easing. Frames 2 to 6 now animate the drop.

## The Keys panel

With Animate on, click {{tweens}} **Keys** on the [animation bar](help:animation-bar). The panel opens above the bar, lined up with the scrubber. It shows the picked shape, or says "Select a shape to view its keyframes."

Each part that changes gets a row with a diamond per key. Click a diamond to pick it and jump to its frame, or drag it to move the key. Click **+ Add key** for parts with no row, including [Following a path](help:follow-path). Press [[Delete]] or [[Backspace]] to drop picked keys. Each change is one [undo](help:undo) step.

## Easings and Motion

The easing menu sets how values move to the next key. Pick **No tween** (holds, then jumps), **Linear**, **Ease in**, **Ease out**, **Ease in and out**, or **Elastic** (bounces past the target).

Beside it, **Motion** picks **Smoothly**, **By half cells**, or **By whole cells** for steadier terminal motion. It shows only when an eased Transform key is picked and snaps only position moves.

## What tweens, and where

Position, size, rotation, colors, matching gradient types, stroke width, Start, End, and Along tween smoothly. Changes that can't blend, like point counts, swap halfway. Tweens run only across untouched [Blank frames](help:frame-kinds) and stop at a Duplicate or Wipe. Change any key, and the frames between update at once.
