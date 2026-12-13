---
title: Video (.mp4)
group: files
summary: Export the animation as an MP4 video.
keywords: video, mp4, movie, h264, vp9, export, animation, share
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/animation.md#exporting
related: export, export-gif, animation
order: 8
---
**Video** in the [Export](help:export) dialog writes the animation as an `.mp4` in your display font, for the sites and phones that play a video better than a GIF.

## What to know

- Every color is kept, though a video is compressed, so colors can shift slightly.
- Each pixel is doubled so cell edges stay sharp, and each frame keeps its own timing.
- It plays once, where a [GIF](help:export-gif) loops.
- A bar shows the frames done, and **Share** sends it to your share sheet where the browser has one.

## When it doesn't seem to work

- **Video** isn't in the list at all where your browser can't encode video. Export a GIF instead.
- It's grayed with Animate off or only one frame.
- Your browser does the encoding (H.264, or VP9 where H.264 isn't available). If it can't encode an animation that large, the export says so: try smaller dimensions, or export a GIF.
