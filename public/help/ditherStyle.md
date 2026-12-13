---
title: Dither style
group: sliders
summary: Floyd–Steinberg scatters dots; Ordered lays a regular pattern.
keywords: dither, floyd, steinberg, ordered, bayer
related: dither, quantize
order: 18
video: walkthrough@11:41
chapter: CGA and dithering
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/characters.md#dither
---
**Dither style** chooses how colors blend together. **Floyd–Steinberg** scatters dots like film grain. **Ordered (Bayer)** lays a regular crosshatch, and stays steady between animation frames.

## When it doesn't seem to work

- Dither style does nothing at [Dither](help:dither) 0. Raise Dither first.
- Like Dither, it needs a color palette, and is offered for the base layer and vector layers.
