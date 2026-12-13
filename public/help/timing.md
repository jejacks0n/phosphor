---
title: Frame timing
group: animation
summary: fps sets the speed of the movie, and Hold keeps one frame on screen longer.
keywords: fps, frames per second, hold, speed, duration, seconds, loop, escape
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/animation.md#timing
related: animation, animation-bar
order: 7
---
Two boxes on the [animation bar](help:animation-bar) control playback speed. **fps** sets frames per second for the whole movie, from 1 to 60 (starting at 8). **Hold** sets how long the current frame stays on screen, in seconds up to 60; a hold of 0 uses the normal frame tick.

Playback loops continuously. Press [[Escape]] in either box before [[Enter]] to restore the previous number.

Projects save fps and every frame's hold. [GIF](help:export-gif) and [Cast](help:export-cast) exports keep per-frame timing too, while [animated ANS](help:export-ansimation) files have no clock and play at the viewer's speed.
