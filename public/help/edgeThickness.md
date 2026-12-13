---
title: Edge thickness
group: sliders
summary: How thick the traced outlines are.
keywords: edges, thickness, outline
related: sliders, edges
order: 16
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#the-left-column
---
**Edge thickness** controls the thickness of the outlines that [Edges](help:edges) traces. It applies to the base layer only; drawing layers are not affected, and it needs a picture (on a blank canvas, or after Flatten, there is nothing for it to work on).

## Where it runs

It works on the picture before it's converted to characters, so it shows in the Preview and the ANSI view, and in every export. See [How the sliders work together](help:sliders) for the order.

## Undo

Moving a slider is an undo step; a whole drag is one step, and **Reset** puts it back. If you moved it and nothing looks different, see [I moved a slider and nothing changed](help:nothing-changed).

## When it doesn't seem to work

- Edge thickness does nothing at Edges 0. Raise [Edges](help:edges) first.
