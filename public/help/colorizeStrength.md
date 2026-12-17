---
title: Colorize
group: sliders
summary: Tints the picture toward one color, keeping its light and shadow.
keywords: colorize, tint, color, strength
related: sliders, hue, invert
order: 2
video: walkthrough@5:32
chapter: Color transforms and adjustments
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#the-left-column
---
**Colorize** tints the picture toward one color while keeping its light and shadow. Drag the slider from 0 to 100% to set the strength. Click the swatch beside it to pick the tint color.

## Where it runs

Colorize runs before characters are picked, so it shows in the [Preview](help:preview), the [ANSI](help:renderStyle) view, and every [export](help:export). See [How the sliders work together](help:sliders) for the full order.

## Undo

A full drag is one [undo](help:undo) step, and **Reset** puts the slider back ([Resetting sliders](help:reset-sliders)). If nothing looks different, see [I moved a slider and nothing changed](help:nothing-changed).

## When it doesn't seem to work

At 0% strength, the tint color does nothing, so raise the slider first. Colorize changes colors, never characters: cells you typed or pinned keep their characters, and their colors take the tint along with the picture's, as paint on your [layers](help:layers) does.
