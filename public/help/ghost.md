---
title: The ghost
group: animation
summary: Nearby frames shown dimmed as a drawing guide (onion skin). It never plays or exports.
keywords: ghost, onion skin, opacity, frames before, frames after, dim, guide
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/animation.md#the-ghost
related: animation, frame-kinds, carrying-cells
order: 6
---
The ghost shows nearby frames dimmed so you can draw by them. It's only a guide: it never plays and never reaches an export. **Ghost** on the animation bar opens a box with its settings.

- **Show ghost**: on by default. Turn it off and the pictures of other frames go.
- **Ghost opacity**: from 0% (not shown) to 100% (solid). It starts at 35%, and this browser remembers it.
- **Frames before**: how many frames before this one show, 1 to 5. It starts at 1, and this browser remembers it.
- **Frames after**: how many frames after this one show, 0 to 5. It starts at 0, and this browser remembers it. They show in one cool blue tint, so a pose ahead never reads as something already drawn.

Each frame further away is fainter than the nearer one.

## Where it shows

On a **Blank** frame, on the ANSI tab and in the Preview, wherever this frame shows nothing. A Wipe has no ghost, and the ghost stops at a Wipe going back. On VECTOR, the shapes a Blank frame carries show as dimmed outlines, whether or not the ghost is on.

## Carried cells aren't a ghost

A Blank frame's cells from the frames before are its own: they play and export, solid. The ghost shows cells kept to their frame with **Keep on this frame only** ([carrying and owning a cell](help:carrying-cells)), and the frames after.
