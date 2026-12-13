---
title: Dither
group: sliders
summary: Mixes palette colors in a fine pattern so gradients come out smooth.
keywords: dither, palette, gradient, bands
related: sliders, ditherStyle, quantize
order: 17
video: walkthrough@11:41
chapter: CGA and dithering
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/characters.md#dither
---
**Dither** blends palette colors in a fine dot pattern where the picture falls between them, so a gradient comes out smooth instead of in harsh bands. It's in the Layer section once a color palette is chosen, and off at 0%.

## Which layers

The base layer and each vector layer have their own Dither. Paint is never dithered, so a drawing layer has none. With Best match or By shape the characters adapt to the dither pattern too.

## When it doesn't seem to work

- Dither needs a color palette (CGA, VGA, Limited count or a Custom color list). On Full color it isn't offered.
- At Dither 0 it's off, and [Dither style](help:ditherStyle) does nothing.
- On a layer using Best match or By shape, its own **Floyd–Steinberg** does nothing, because those cells are matched one at a time over what's under them. **Ordered (Bayer)** works there.
- While you edit the base, the cells under the edit lose their dither until you let go (Best match) or pause (By shape).
