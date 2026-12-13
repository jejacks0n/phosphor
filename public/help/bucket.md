---
title: Paint Bucket
group: tools
summary: Fills what you see in the foreground color.
keywords: bucket, fill, tolerance, contiguous, feather, all layers, cells, colors only, walls
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#other-tools
related: gradient, wand, preview, draw-with, fill-spread
order: 4
---
The {{bucket}} **Paint Bucket** ([[G]]) fills matching areas in the foreground color from your [color pair](help:color-pair). Set **Tolerance**, **Contiguous** (off fills every match across the canvas), and **Feather** to soften the edge. See [When a fill spreads too far](help:fill-spread) for tuning tips.

## How it fills

Text and lines on the selected [layer](help:layers) act as walls, so a fill stops at them. With **All layers** on (the default), the fill reads every visible layer. Turn it off to read only the selected layer. Either way, the fill lands on the selected layer.

In the [ANSI](help:renderStyle) view, the **Fill** menu offers **Colors only** (the default) and **Cells**, which fills whole cells. **Match** picks what a cell must share with your click, and **Set** picks what the fill writes. With a [selection](help:selections), the fill stays inside it.

## When it doesn't seem to work

- With a selection, clicking outside it fills nothing.
- A slow fill shows "Filling…", and clicks during it are ignored.
- A foreground color of None leaves nothing to paint. Pick a color first in the [color picker](help:color-picker).
