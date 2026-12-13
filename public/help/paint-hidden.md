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
Paint can sit safely on your [layer](help:layers) without showing on screen. Checking these three things usually finds it right away.

## The layer eye is off

Clicking the {{eye}} eye next to a layer hides it from both the canvas and [exports](help:export). Hiding isn't an [undo](help:undo) step and never erases your strokes. Click {{eye-hidden}} again to bring the layer back.

## A layer above covers it

Any layer higher in the stack covers the cells below it. Check the layers above yours for paint or opaque fills, or drag your layer higher up.

## Pinned glyphs and Monochrome ASCII

Typed text and [pinned characters](help:base-layer) keep their own glyph. Painting over them changes their color without swapping the glyph. On the [base layer](help:base-layer) in **Monochrome ASCII**, painting unpins the cells it touches so ASCII glyphs appear, and any color you paint shows in the [ANSI view](help:renderStyle) as the gray value it converts to.
