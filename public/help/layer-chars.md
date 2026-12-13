---
title: Layer characters
group: layers
summary: Each layer has its own settings for turning art into characters.
keywords: layer characters, choose characters, character set, seed, solids, pattern light, dither, layer settings
video: walkthrough@7:35
chapter: Every layer has its own characters
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/characters.md#each-layers-own-character-settings
related: layers, merging, charChoice
order: 6
---
Each [layer](help:layers) keeps its own way to turn art into glyphs. It saves [Choose characters](help:charChoice), [Characters](help:chars), [Character seed](help:seed), [Solids](help:solids), and [Pattern light](help:patternLight). The [base](help:base-layer) and [vector layers](help:vector-layers) also save [Dither style](help:ditherStyle) and [Dither](help:dither) when a palette is set.

## What changes per layer

Options in **Characters** change only the active layer. They tell that layer how paint, photos, or shapes pick glyphs. [Art style](help:renderStyle) and [Color palette](help:quantize) still span the whole canvas. New layers copy rules from the layer picked when made.

## When it doesn't seem to work

- Seams can show where cells from two layers meet if their rules don't match.
- [Merging](help:merge-down) into a layer with new rules asks first, since some cells can swap glyphs.
- A [drawing layer](help:drawing-layers) hides Dither because paint won't dither.
- In a [shared room](help:drawing-together), only the host sets layer glyph rules.
