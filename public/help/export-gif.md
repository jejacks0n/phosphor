---
title: GIF
group: files
summary: Export the animation as a looping GIF, or a still drawing's blink.
keywords: gif, animation, loop, export, share, blink, frames, palette
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/animation.md#exporting
related: export, export-mp4, export-png, animation
order: 7
---
**GIF** in the [Export](help:export) dialog writes the animation as a looping picture in your display font, for anywhere an image goes. It's under **Animated**, and it's picked first when the drawing has frames and Animate is on.

## What to know

- It holds 256 colors, one palette for the whole movie.
- Each frame keeps its own time, but a frame shorter than 2 hundredths of a second is written as 2, since browsers slow anything shorter.
- A bar beside the buttons shows how many frames are done.
- **Share** sends it to your share sheet instead of downloading it, where the browser has one.

## A still drawing's blink

While a still drawing has a cell that blinks ([iCE colors](help:ice-colors) off), GIF is offered too: two looping frames, the letters on and off, timed as the ANSI view shows them. An animated drawing's GIF is steady.

## When it doesn't seem to work

- It's grayed with Animate off or only one frame, unless something blinks.
- An animation too large (more than 500 million pixels across its frames) says so. Use fewer frames or a smaller drawing, or export a [Cast](help:export-cast).
