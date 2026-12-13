---
title: Frame timing
group: animation
summary: fps sets the speed of the whole movie, and Hold keeps one frame on screen longer.
keywords: fps, frames per second, hold, speed, duration, seconds, loop, escape
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/animation.md#timing
related: animation, animation-bar
order: 7
---
Two fields on the animation bar set the timing.

- **fps**: one frames-per-second number for the whole movie. It starts at 8 and can be 1 to 60.
- **Hold**: how long this frame stays, in seconds, up to 60. A hold of 0 advances on the normal frame tick.

Playback loops. Press [[Escape]] in either field, before Enter, to put back the number in use.

A project keeps the frames per second and every hold. GIF and Cast exports keep each frame's timing too; animated ANS files have no clock, so their speed depends on the viewer.
