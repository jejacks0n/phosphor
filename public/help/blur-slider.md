---
title: Blur
group: sliders
summary: Softens noise and fine detail in the picture.
keywords: blur, soften, noise
related: sliders, sharpen, flatten
order: 12
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#the-left-column
---
**Blur** softens noise and fine detail in your picture. It sits under [Image filters](help:image-filters), so it acts on the [base layer](help:base-layer) alone and skips [drawing layers](help:drawing-layers). It needs a picture: on a blank canvas or after [Flatten](help:flatten-layers), there's no image to blur.

## Where it runs

Blur runs before the picture turns into cells. You see it in the [Preview](help:preview), the [ANSI](help:renderStyle) view, and every [export](help:export). See [How the sliders work together](help:sliders) for the order.

## Undo

A full drag is one [undo](help:undo) step, and **Reset** puts it back ([Resetting sliders](help:reset-sliders)). If nothing looks different, check [I moved a slider and nothing changed](help:nothing-changed).
