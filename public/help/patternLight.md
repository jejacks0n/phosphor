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
**Pattern light** sets how a character's foreground and background colors mix together. At 0%, they blend by simple average. At 100%, they blend like light on a screen, so shaded blocks look brighter.

## When it doesn't seem to work

Pattern light shows with [By shape](help:by-shape), and with **Best match** when a [color palette](help:quantize) is active ([Choose characters](help:charChoice)). On Full color, `▄` already shows both cell halves exactly, so nothing blends.
