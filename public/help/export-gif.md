---
title: GIF
group: files
summary: Export your movie as a looping GIF, or capture a still drawing's blink.
keywords: gif, animation, loop, export, share, blink, frames, palette
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/animation.md#exporting
related: export, export-mp4, export-png, animation
order: 7
---
**GIF** in the [Export](help:export) dialog saves a [movie](help:animation) as a looping image in your display [font](help:font). It sits under **Animated** and opens first when Animate is on with two or more frames.

## Limits and timing

A GIF holds up to 256 colors in [one palette](help:movie-palette) for the whole movie. Each frame keeps its own [timing](help:timing). Delays shorter than 0.02 seconds round up to 0.02, because browsers slow faster ones. A progress bar tracks frames, and **Share** sends the GIF to your share sheet where supported.

## Blinking stills

When a still drawing has blinking cells ([iCE colors](help:ice-colors) off), GIF turns on too. It saves a two-frame loop that blinks text on and off to match the [ANSI](help:renderStyle) view. Animated GIFs keep blinking cells steady.

## When it doesn't seem to work

GIF stays off when Animate is off or with one frame, unless something blinks. Movies over 500 million total pixels across frames are refused. Use fewer frames, a smaller grid, or [Cast](help:export-cast).
