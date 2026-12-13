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
Colorize tints the picture toward a single color while keeping its light and shadow. The slider is the strength, from 0 to 100%; the swatch beside it picks the color.

## Where it runs

It works on the picture before it's converted to characters, so it shows in the Preview and the ANSI view, and in every export. See [How the sliders work together](help:sliders) for the order.

## Undo

Moving a slider is an undo step; a whole drag is one step, and **Reset** puts it back. If you moved it and nothing looks different, see [I moved a slider and nothing changed](help:nothing-changed).

## When it doesn't seem to work

- At Strength 0 the color does nothing. Raise the strength first.
- Colorize only changes the picture. Cells you typed or pinned keep their characters, and a layer above can cover what changes.
