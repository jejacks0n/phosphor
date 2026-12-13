---
title: Animation
group: animation
summary: Frame-by-frame movies, with the ghost, tweens and animated exports.
keywords: animation, animate, frames, ghost, onion skin, tween, keys, gif, video, cast, timing, fps
video: walkthrough@6:53
chapter: Make it move
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/animation.md#turning-it-on
related: vector, saving, merging
order: 1
---
Toggle the **Animate** switch on the tab bar and the animation bar appears under the canvas. The base layer stays fixed beneath all frames; drawing layers and vector shapes change across frames.

## Frames

**Add frame** adds one of three kinds: **Blank** (what earlier frames drew shows solid), **Duplicate** (a copy of the frame showing) or **Wipe** (a clean slate). The **Ghost** shows the frames around the one you're on. **fps** and **Hold** set the timing.

## Exporting

With more than one frame, Export's **Animated** group offers GIF, video (`.mp4`), animated ANS, animated UTF-8 ANS and Cast. A movie saves in a `.pho` project.

## When it doesn't seem to work

- Animate is unavailable without an image or canvas, in a room, and on a canvas over 40,000 cells.
- Merge down and Flatten are off with more than one frame; Bake still works.
- Limits: 1,000 frames, 40,000 cells a frame and 4 million cells across the frames.
