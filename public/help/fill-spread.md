---
title: When a fill spreads too far, or not far enough
group: why
summary: What the Paint Bucket goes by, and why it stops at a line, leaks past one, or fills something else too.
keywords: bucket, fill, leak, spreads, stops, wall, tolerance, contiguous, feather, all layers, selection, art layer
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#other-tools
related: bucket, gradient, wand, preview, layers
order: 3
---
The [Paint Bucket](help:bucket) looks at the image on screen, not raw layer data. Tool options control where paint spreads or stops.

## Why it spreads too far

**Tolerance** sets how much shade change counts as a match. Lower it to stop at soft edges.

Turn **Contiguous** off to fill all matches on the canvas, not just joined areas. **All layers** checks every visible [layer](help:layers) at once. Turn it off to fill on the active layer alone.

Solid blocks or colored spaces aren't walls. They only stop paint by color difference. If a box shade matches what's inside while **All layers** is on, lower **Tolerance** or turn **All layers** off.

## Why it stops early

Text and lines on your layer act as walls that block paint. With a [selection](help:selections), paint stays inside it, and outside clicks do nothing. Starting inside an [art layer](help:art-layers) keeps paint in that drawing. Setting your foreground color in the [color pair](help:color-pair) to None paints nothing.

## Soft edges and Cells mode

**Feather** blurs the edge and can creep over sharp lines. In the [ANSI view](help:renderStyle), **Cells** mode fills whole cells using **Match** (**FG**, **BG**, **Char**) and paints right across text and lines. Turn on **Pixels** in the [Preview](help:preview) to see the pixel map the bucket reads.

## When it doesn't seem to work

Large fills show "Filling…" and ignore clicks until done. You also can't fill onto a hidden layer.
