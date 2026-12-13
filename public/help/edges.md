---
title: Edges
group: sliders
summary: Traces outlines in the edge color.
keywords: edges, outline, trace
related: sliders, edgeThickness, sharpen
order: 15
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#the-left-column
---
**Edges** traces outlines in the edge color you pick beside it. It applies to the base layer only; drawing layers are not affected, and it needs a picture (on a blank canvas, or after Flatten, there is nothing for it to work on).

## Where it runs

It works on the picture before it's converted to characters, so it shows in the Preview and the ANSI view, and in every export. See [How the sliders work together](help:sliders) for the order.

## Undo

Moving a slider is an undo step; a whole drag is one step, and **Reset** puts it back. If you moved it and nothing looks different, see [I moved a slider and nothing changed](help:nothing-changed).

## When it doesn't seem to work

- At Edges 0 nothing is traced, and [Edge thickness](help:edgeThickness) does nothing either.
