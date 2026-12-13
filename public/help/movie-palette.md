---
title: A movie's palette
group: animation
summary: With a Color count palette, one palette is picked from every frame, so colors stay put.
keywords: palette, color count, movie, frames, quantize, colors, gif, dither
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/animation.md#whats-off-with-frames-and-why
related: animation, quantize, dither, palettes
order: 8
---
With a **Color count** palette, a movie has one palette for the whole movie, picked from every frame, so colors stay put from frame to frame instead of shifting as each frame picks its own.

The palette applies to every layer on every frame, as it does to a still.

## A GIF

A GIF holds 256 colors, one palette for the whole movie.

## Dither

**Dither** touches the picture under the frames, which holds still, and the shapes, which are dithered where each frame has them. With Floyd–Steinberg, a shape that moves can shift the pattern below and to its right. Your frames' painting keeps its own colors.
