---
title: Cast (.cast)
group: files
summary: Export your movie as an asciinema recording.
keywords: cast, asciinema, recording, terminal, web player, export, animation
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/animation.md#exporting
related: export, export-ansimation, animation
order: 10
---
**Cast** in [Export](help:export) saves an asciinema recording. It plays back in a [terminal](help:terminal-looks-wrong) or web player with exact [frame timing](help:timing). Every glyph stays intact.

## Playback and colors

The terminal or player must be at least as wide and tall as your art. Colors save in 24-bit, or in palette colors with VGA or CGA ([Colors](help:quantize)). Bright backgrounds play steady without blinking, and Cast files carry no [SAUCE](help:sauce) record.

## When it doesn't seem to work

Cast turns off when [Animate](help:animation) is off or with one frame.
