---
title: A tool is grayed out
group: why
summary: Why a tool or command can be off.
keywords: disabled, grayed out, tool, off, room, locked
related: layers, merging, nothing-changed
order: 3
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#the-left-column
---
Tools and buttons turn off when the current canvas can't use them. Point at a grayed control to see why.

## Rooms and art layers

In a [shared room](help:rooms), only the host sets glyph options or runs [Flatten](help:flatten-layers). Co-artists see Layer settings off ("Only the host changes character settings in a room."), and both Font and palette **Manage** buttons off.

Inside an [art layer](help:art-layers), Drawing settings and **Manage** for fonts and palettes stay off until you leave it.

## Movies and blank canvases

In a [movie](help:animation) with frames, **Flatten** is off since the base sits under every frame. On a blank canvas or after **Flatten**, [Image filters](help:image-filters) turn off and say they need an image.

## Conditional sliders

[Dither](help:dither) shows only when a palette is active. [Smoothing](help:smoothing) shows only when the [base layer](help:base-layer) has an image.
