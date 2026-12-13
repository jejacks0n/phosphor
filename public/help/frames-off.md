---
title: What's off with frames, and why
group: why
summary: Why Merge down, Flatten, rooms and some sizes are unavailable in an animation, and what still works.
keywords: animation, frames, merge down off, flatten off, room, limit, 1000 frames, 40000 cells, animate unavailable
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/animation.md#whats-off-with-frames-and-why
related: animation, merging, flatten, rooms
order: 6
---
These are off while there's more than one frame, or Animate can't be turned on.

- **Merge down** is off for every layer: merging into the base would put one frame's drawing under all of them, since the base is shared.
- **Flatten** is off, since it replaces the picture under every frame.
- **Rooms**: a room holds one still document, so **Animate** is off in a room and a movie can't start one.
- **Size**: at most 1,000 frames, 40,000 cells a frame and 4 million cells across the frames, so a 200 × 200 canvas holds 100 frames. Animate is off over 40,000 cells, and the grid can only grow as far as the frames allow.
- **Inside an art layer** the frame controls are off. Exit the art layer to change frames.

## What still works

- **Bake** works on every frame. A movie's shapes stay shapes, in baked colors.
- **Sliders** change every frame, since they all sit on the same base.
- **Color count** gives one palette for the whole movie ([a movie's palette](help:movie-palette)).
- **Dither** touches the picture under the frames, and the shapes.
