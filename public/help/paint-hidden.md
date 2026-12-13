---
title: My paint doesn't show
group: why
summary: Reasons paint can be on a layer and not on screen.
keywords: paint, hidden, covered, layer, eye, pinned
related: nothing-changed, layers, merging
order: 2
video: walkthrough@4:01
chapter: Layers
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#hiding-and-showing-layers
---
Paint you made can fail to show for a few reasons the docs give.

## The layer is hidden

The eye next to a layer hides it from the screen and the exports. Hiding isn't an undo step, and it doesn't change what's drawn. Show it again and it's all there.

## A layer above covers it

A layer higher in the stack covers the cells it draws in. Check the layers above, or move yours up.

## Pinned characters

Typed cells and pinned characters keep their character. Paint over one recolors it but doesn't change the character. In Monochrome ASCII, paint on the base takes the pin off the cells it touches, so the paint shows as your ASCII characters.

## When it doesn't seem to work

- With Monochrome ASCII every cell shows white on black, so a color you painted shows in the ANSI view as the gray it acts as.
