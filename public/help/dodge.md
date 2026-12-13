---
title: Dodge
group: tools
summary: Lightens colors, most in the shadows, midtones, or highlights.
keywords: dodge, retouch, lighten, range, shadows, highlights, midtones
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#other-tools
related: burn, blur
order: 7
---
{{dodge}} **Dodge** ([[O]]) lightens colors. It uses a soft round tip like the [Brush](help:brush), changing existing colors instead of painting new ones.

## Range

**Range** picks which tones change most: **Shadows** for dark areas, **Highlights** for light areas, and **Midtones** (the default) for tones in between. Midtones leaves pure black and white alone. Press [[O]] again to cycle through the ranges.

## When it doesn't seem to work

- On a [drawing layer](help:drawing-layers), Dodge changes only what that layer holds. Empty spots won't change.
- Dodge changes colors only, never characters.
- It reads stored colors before color adjustments, so with a [palette](help:quantize) the result snaps to palette colors.
