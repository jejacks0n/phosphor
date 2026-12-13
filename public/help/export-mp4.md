---
title: Video (.mp4)
group: files
summary: Export your movie as an MP4 video.
keywords: video, mp4, movie, h264, vp9, export, animation, share
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/animation.md#exporting
related: export, export-gif, animation
order: 8
---
**Video** in the [Export](help:export) dialog saves your [movie](help:animation) as an `.mp4` in your display [font](help:font). This works well on phones and sites that prefer video over [GIF](help:export-gif).

## Encoding and playback

Video keeps all 24-bit colors, though encoding can shift colors slightly. Each pixel doubles to keep cell edges crisp, and frames keep their own [timing](help:timing). Unlike GIF, an MP4 plays once instead of looping. A progress bar tracks frames, and **Share** sends the video to your share sheet where supported.

## When it doesn't seem to work

- **Video** stays hidden if your browser can't encode video; export a GIF instead.
- Video turns off when Animate is off or with one frame.
- Your browser encodes with H.264, or VP9 if H.264 isn't supported. Large movies may fail to encode; shrink the grid or export a GIF.
