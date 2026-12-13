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
**Posterize** cuts each color channel down to the number of steps you choose. That turns smooth gradients into flat bands. It starts at 1 (off) and runs after most adjustments, right before [Threshold](help:threshold).

## Where it runs

Posterize runs before characters are picked, so it shows in the [Preview](help:preview), the [ANSI](help:renderStyle) view, and every [export](help:export). See [How the sliders work together](help:sliders) for the full order.

## Undo

A full drag is one [undo](help:undo) step, and **Reset** puts the slider back ([Resetting sliders](help:reset-sliders)). If nothing looks different, see [I moved a slider and nothing changed](help:nothing-changed).
