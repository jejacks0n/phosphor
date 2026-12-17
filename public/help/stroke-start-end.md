---
title: Start and End
group: animation
summary: How much of a shape's outline is drawn, keyed to draw a line on or run a streak along it.
keywords: start, end, trim, draw on, stroke, outline, streak, percent, keys panel
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/animation.md#start-and-end
related: tweens, fill-stroke, follow-path, animation
order: 9
---
**Start** and **End** control how much of a shape's outline is drawn, in percents from 0 to 100. Turn on [Animate](help:animation) and add them from **+ Add key** in the Keys panel ([Tweens](help:tweens)), right after Style. You can key and tween them just like any other part.

A closed shape cut short has its fill cut with it: the fill closes straight across from where the outline ends back to where it starts. **VECTOR** still shows the full path, with the hidden stretch dashed in the shape's [stroke](help:fill-stroke) color.

## Dragging the handles

Select one shape on **VECTOR** that has a Start or End row. A round handle sits on the path at each point. Drag a handle with [Vector select](help:vselect) to set that value and key it on the current frame. A tag like "End 55%" follows while you drag, and each drag is one [undo](help:undo) step.

Where a Start or End handle covers a box handle, the round handle wins. Click the same spot again to grab the box handle below it.

## Two things to try

To draw a line on, key **Start** at 0 on its first frame. Then key **End** from 0 on that frame to 100% on a later frame. The line grows along its path.

To run a streak along a line, key **End** from 0 to 100% over frames 1 to 15. Key **Start** from 0 to 100% over frames 1 to 20. The head leads, the tail follows, and the line vanishes by frame 20. A shape [following the path](help:follow-path) can use **Stay with line end** to ride the tip as it draws.

## When it doesn't seem to work

The handles show only with **Animate** on and more than one frame. Typed values past 0 or 100 stay clamped to that range.
