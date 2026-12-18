---
title: Dither
group: sliders
summary: Mixes palette colors in a fine dot pattern so blends stay smooth.
keywords: dither, palette, gradient, bands
related: sliders, ditherStyle, quantize
order: 17
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/characters.md#dither
video: https://vimeo.com/1256011296
poster: dither.jpg
---
**Dither** mixes palette colors in a fine dot pattern. That makes blends look smooth instead of banded. It shows in **Characters** once a [color palette](help:quantize) is active, and turns off at 0%.

## Which layers and modes

The [base layer](help:base-layer) and each [vector layer](help:vector-layers) keep their own Dither. Paint never dithers, so [drawing layers](help:drawing-layers) don't have it. With **Random**, **By intensity**, or **By brightness**, Dither mixes pixels. With **Best match** or **By shape**, [Floyd–Steinberg](help:ditherStyle) carries color error from cell to cell. **Ordered (Bayer)** nudges each cell by its spot on the grid.

## When it doesn't seem to work

- Dither needs a color palette (CGA, VGA, [Limited count](help:colorCount), or a [Custom color list](help:custom-colors)). It hides on Full color.
- At Dither 0, dithering is off, and [Dither style](help:ditherStyle) does nothing.
- An upper vector layer using a [plugin solver](help:plugin-parts) uses **Ordered (Bayer)** only.
- While you edit the base, cells under the edit drop dither until you release (**Best match**) or pause (**By shape**).
