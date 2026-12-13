---
title: Simplify
group: sliders
summary: Groups similar colors into clean, flat shapes.
keywords: simplify, flatten, shapes, colors
related: sliders, blur-slider, sharpen
order: 13
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#the-left-column
---
The **Simplify** slider (its id is `flatten`) groups close colors into clean, flat shapes. It sits under [Image filters](help:image-filters), so it acts on the [base layer](help:base-layer) alone and skips [drawing layers](help:drawing-layers). It needs a picture: on a blank canvas or after [Flatten](help:flatten-layers), there's no image to work on. To drop the image and edit plain cells, see [Flatten](help:flatten-layers).

## Where it runs

Simplify runs before the picture turns into cells. You see it in the [Preview](help:preview), the [ANSI](help:renderStyle) view, and every [export](help:export). See [How the sliders work together](help:sliders) for the order.

## Undo

A full drag is one [undo](help:undo) step, and **Reset** puts it back ([Resetting sliders](help:reset-sliders)). If nothing looks different, check [I moved a slider and nothing changed](help:nothing-changed).
