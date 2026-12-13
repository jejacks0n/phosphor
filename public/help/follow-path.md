---
title: Following a path
group: vector
summary: Attach a shape or art layer to a line so it moves along it.
keywords: follow a path, along, guide, path, animate, rotate to face path, stop following, keys panel
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/vector.md#following-a-path
related: vector, tweens, vselect, animation
order: 7
---
A shape or [art layer](help:art-layers) can follow a line or another shape. During an [animation](help:animation), it moves along that path.

## Setting it up

Turn on **Animate**, then pick one shape or art layer with [Vector select](help:vselect). In the **Keys** panel ([Tweens](help:tweens)), open **+ Add key** and pick **Follow a path…** at the bottom. Next, click the line or shape to follow on any [vector layer](help:vector-layers). Press [[Escape]], click empty space, switch tools or tabs, or turn Animate off to cancel.

The follower snaps its center to the closest point on the path. The link lasts across frames. Clicking a follower highlights its path with a dashed line.

## The Along menu

Open the follower's **Along** menu in the Keys panel to set how it rides. You can pick **Move along path using its own keys**, **Stay with line start**, or **Stay with line end**. Turn on **Rotate to face path** so shapes turn along the curve (shapes only).

Set **Motion** to **Smoothly**, **By half cells**, or **By whole cells**. Pick **Stop following path** to unlink it. Drag a follower with Vector select to slide it along the path. Arrow keys step by 1%, [[Shift]] by 10%, and [[Alt]] by 0.1%.

## Guides

Check **Guide** in the Keys panel to mark a path as guide-only. Guides draw as thin dashed outlines on [VECTOR](help:vector). They stay hidden in cells and exports.

## When it doesn't seem to work

**Follow a path…** shows only for one shape or art layer that isn't following a path yet, never for a [group](help:vector-groups). Art layers, groups, and shapes following another path can't act as paths. A shape that others follow can't follow another path either.
