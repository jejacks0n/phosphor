---
title: Simplify
group: sliders
summary: Groups similar colors into clean, simplified shapes.
keywords: simplify, flatten, shapes, colors
related: sliders, blur-slider, sharpen
order: 13
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#the-left-column
---
This is the **Simplify** slider (its id is `flatten`; it is not the Flatten command). It groups similar colors together into clean, simplified shapes. It applies to the base layer only; drawing layers are not affected, and it needs a picture (on a blank canvas, or after Flatten, there is nothing for it to work on). To end the picture and work on it as cells, see Flatten under [Merging](help:merging).

## Where it runs

It works on the picture before it's converted to characters, so it shows in the Preview and the ANSI view, and in every export. See [How the sliders work together](help:sliders) for the order.

## Undo

Moving a slider is an undo step; a whole drag is one step, and **Reset** puts it back. If you moved it and nothing looks different, see [I moved a slider and nothing changed](help:nothing-changed).
