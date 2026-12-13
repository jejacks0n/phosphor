---
title: A movie's palette
group: animation
summary: With Color count, one palette covers every frame so colors stay steady.
keywords: palette, color count, movie, frames, quantize, colors, gif, dither
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/animation.md#whats-off-with-frames-and-why
related: animation, quantize, dither, palettes
order: 8
---
With a [Color count](help:colorCount) palette, a movie picks one shared [palette](help:quantize) across every frame. That keeps colors steady from frame to frame instead of shifting.

The palette applies to every layer on every frame, just like in a still drawing. A [GIF](help:export-gif) holds up to 256 colors in one palette for the whole movie.

## Dither

[Dither](help:dither) touches the fixed base picture and the shapes on each frame. With [Floyd–Steinberg](help:ditherStyle), moving a shape can shift the dither pattern below and to its right. Frame paint keeps its own colors.
