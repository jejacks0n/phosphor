---
title: Edge thickness
group: sliders
summary: Controls how thick the traced outlines are.
keywords: edges, thickness, outline
related: sliders, edges
order: 16
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#the-left-column
---
**Edge thickness** sets how wide the outlines from [Edges](help:edges) are. It sits under [Image filters](help:image-filters), so it affects only the [base layer](help:base-layer) and leaves [drawing layers](help:drawing-layers) alone. It needs a picture: on a blank canvas or after [Flatten](help:flatten-layers), there is no image to trace.

## Where it runs

Edge thickness runs before characters are picked, so it shows in the [Preview](help:preview), the [ANSI](help:renderStyle) view, and every [export](help:export). See [How the sliders work together](help:sliders) for the full order.

## Undo

A full drag is one [undo](help:undo) step, and **Reset** puts the slider back ([Resetting sliders](help:reset-sliders)). If nothing looks different, see [I moved a slider and nothing changed](help:nothing-changed).

## When it doesn't seem to work

Edge thickness does nothing when **Edges** is 0. Raise [Edges](help:edges) first.
