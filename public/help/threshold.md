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
**Threshold** splits the picture into **Dark color** and **Light color** (black and white by default). Tones at or above the slider level take the light color. It runs last among **Adjustments**.

## Where it runs

Threshold runs before characters are picked, so it shows in the [Preview](help:preview), the [ANSI](help:renderStyle) view, and every [export](help:export). See [How the sliders work together](help:sliders) for the full order.

## Undo

A full drag is one [undo](help:undo) step, and **Reset** puts the slider back ([Resetting sliders](help:reset-sliders)). If nothing looks different, see [I moved a slider and nothing changed](help:nothing-changed).

## When it doesn't seem to work

At Threshold 0, the two colors do nothing, so raise the level first. With Threshold on, your Dark and Light colors set the image before your [palette](help:quantize) runs.
