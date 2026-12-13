---
title: The base layer
group: layers
summary: Your picture, converted into character cells, and the sliders that shape it.
keywords: base, base layer, picture, converter, pinned characters, bake, flatten, smoothing
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#the-base-layer
related: layers, merging, sliders
order: 2
---
The **base layer** holds your source image. The converter shrinks the picture to fit the grid and reads two colors per cell (top half and bottom half). Then it picks a character from your [Characters](help:chars) set using [Choose characters](help:charChoice).

## Editing the base

Painting, erasing, and swapping colors change the base's own pixels on top of the image. Those pixels stay exact and never go through [image filters](help:image-filters). Your original image stays untouched unless you {{bake}} [Bake](help:bake).

Characters pinned on the base stay as they are. Characters get pinned when you type or draw on the base, open a file with **Draw on top**, [Merge down](help:merge-down), or [Flatten](help:flatten-layers).

## Sliders and filters

[Transforms](help:sliders), [Adjustments](help:sliders), and [Image filters](help:image-filters) change the picture before it converts to cells. Bake locks those changes into a new base image and resets the sliders.

## When it doesn't seem to work

Image filters work only when the base is picked and has a picture. On a blank canvas or after Flatten, a note says so. Nothing sits under the base, so Merge down is off on it.
