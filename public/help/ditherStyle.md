---
title: Dither style
group: sliders
summary: Floyd–Steinberg scatters dots; Ordered lays a grid pattern.
keywords: dither, floyd, steinberg, ordered, bayer
related: dither, quantize
order: 18
video: walkthrough@11:41
chapter: CGA and dithering
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/characters.md#dither
---
**Dither style** picks how palette colors mix. **Floyd–Steinberg** scatters dots like film grain. **Ordered (Bayer)** lays a grid pattern that holds still between [animation](help:animation) frames.

## When it doesn't seem to work

Dither style does nothing while [Dither](help:dither) is at 0. Raise Dither first. It needs a [color palette](help:quantize), and shows only on the [base layer](help:base-layer) and [vector layers](help:vector-layers).
