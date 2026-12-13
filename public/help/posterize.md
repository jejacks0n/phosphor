---
title: Posterize
group: sliders
summary: Cuts each color channel to a few flat steps.
keywords: posterize, bands, flat
related: sliders, threshold
order: 10
video: walkthrough@5:32
chapter: Color transforms and adjustments
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#the-left-column
---
**Posterize** cuts each color channel to the number of steps you set, making flat, poster-like bands. It is off at 1, its default. It runs after the other adjustments, before Threshold.

## Where it runs

It works on the picture before it's converted to characters, so it shows in the Preview and the ANSI view, and in every export. See [How the sliders work together](help:sliders) for the order.

## Undo

Moving a slider is an undo step; a whole drag is one step, and **Reset** puts it back. If you moved it and nothing looks different, see [I moved a slider and nothing changed](help:nothing-changed).
