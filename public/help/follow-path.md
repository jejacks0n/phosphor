---
title: Following a path
group: vector
summary: Attach a shape or art layer to a line so it moves along it in an animation.
keywords: follow a path, along, guide, path, animate, rotate to face path, stop following, keys panel
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/vector.md#following-a-path
related: vector, tweens, vselect, animation
order: 7
---
A shape or an art layer can follow a line or another shape (its path), so it moves along it during an animation.

## Setting it up

1. Turn on **Animate**.
2. Select the one shape or art layer that should move, with Vector select.
3. In the **Keys** panel, open **+ Add key** and choose **Follow a path…** at the bottom.
4. Click the line or shape to follow, on any vector layer. [[Esc]], a click on empty canvas, another tool or tab, or turning Animate off cancels.

The follower's middle goes onto the path at the point nearest where it was. The link lasts its whole life, whatever happens to the path on each frame. A selected follower's path shows dashed in the accent color.

## The Along row

The follower's **Along** menu chooses how it follows.
- **Move along path using its own keys**, **Stay with line start** or **Stay with line end** (as the path is trimmed).
- **Rotate to face path** turns it the way the path runs (shapes only).
- **Motion**: **Smoothly**, **By half cells** or **By whole cells**.
- **Stop following path** lets go.

Dragging a follower with Vector select slides it along the path; the arrow keys step it by 1%, [[Shift]] 10%, [[Alt]] 0.1%.

## Guides

**Guide** in the Keys panel turns a path others follow into one that draws nothing in the cells or exports. It shows on VECTOR as a thin dashed outline.

## When it doesn't seem to work

- **Follow a path…** is only there for one selected shape or art layer that isn't following a path already. A group isn't offered it.
- An art layer can't be a path, nor a group, nor a shape that follows another path; a message says so. A shape others follow can't follow a path.
