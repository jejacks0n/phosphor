---
title: What's off with frames, and why
group: why
summary: Why Merge down, Flatten, rooms and some sizes are unavailable in an animation, and what still works.
keywords: animation, frames, merge down off, flatten off, room, limit, 1000 frames, 40000 cells, animate unavailable
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/animation.md#whats-off-with-frames-and-why
related: animation, merging, flatten, rooms
order: 6
---
Some commands lock when you have more than one frame, or keep **Animate** turned off. That keeps the shared [base layer](help:base-layer) intact and stays inside memory limits.

## What turns off with frames

[Merge down](help:merge-down) turns off because all frames share one base. Merging would push one frame's paint onto every frame. [Flatten](help:flatten-layers) stays off for the same reason. [Rooms](help:rooms) only hold one still drawing, so **Animate** turns off in rooms and movies can't start one.

Movies cap at 1,000 frames, 40,000 cells per frame, and 4 million cells in all. A 200 × 200 grid fits 100 frames. **Animate** stays off over 40,000 cells, and [grid resizing](help:cols) stops where frames allow. Frame tools also lock while editing inside an [art layer](help:art-layers).

## What still works

{{bake}} [Bake](help:bake) updates every frame at once, and vector shapes stay shapes in baked colors. [Sliders](help:sliders) affect every frame on the shared base. [Color count](help:colorCount) builds [one palette for all frames](help:movie-palette), and [Dither](help:dither) still works on both the base and shapes.
