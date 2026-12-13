---
title: Threshold
group: sliders
summary: Splits the picture into two colors.
keywords: threshold, two colors, black and white
related: sliders, posterize, colorizeStrength
order: 11
video: walkthrough@5:32
chapter: Color transforms and adjustments
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#the-left-column
---
**Threshold** splits the picture into its two colors, **Dark color** and **Light color** (black and white by default). Tones at or above the level take the light one. It runs after the other adjustments, last.

## Where it runs

It works on the picture before it's converted to characters, so it shows in the Preview and the ANSI view, and in every export. See [How the sliders work together](help:sliders) for the order.

## Undo

Moving a slider is an undo step; a whole drag is one step, and **Reset** puts it back. If you moved it and nothing looks different, see [I moved a slider and nothing changed](help:nothing-changed).

## When it doesn't seem to work

- At Threshold 0 the two colors do nothing. Raise the level first.
- With Threshold on, the colors you picked for Dark and Light are what the picture becomes; a palette is applied after it.
