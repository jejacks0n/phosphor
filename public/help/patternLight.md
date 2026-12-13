---
title: Pattern light
group: sliders
summary: How a character's foreground and background colors blend.
keywords: pattern light, blend, shade, screen
related: solids, by-shape, charChoice
order: 22
video: walkthrough@10:54
chapter: By shape, High-res, and Solids
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/characters.md#tuning-best-match-and-by-shape
---
**Pattern light** controls how a character's foreground and background colors blend. At 0% they blend by simple average. At 100% they blend like light on a screen, so shaded cells read lighter.

## When it doesn't seem to work

- It shows with By shape, and with Best match on a color palette. On Full color, `▄` already shows a cell's two halves exactly, so there's nothing to blend.
