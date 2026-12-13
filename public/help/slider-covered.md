---
title: The picture changed but the canvas didn't
group: why
summary: A slider moved the base but a layer above or pinned cells hide it.
keywords: covered, base, pinned, hidden, layer above
related: nothing-changed, paint-hidden, layers
order: 4
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#pinned-characters
---
The [sliders](help:sliders) change only the [base layer's](help:base-layer) image. Because you see every visible [layer](help:layers) stacked up, a layer on top can cover that change.

## Layers above and hiding the base

Any higher layer hides cells underneath it. Your base updated behind it, so hide or move the top layer to see. Turning off the base's {{eye}} eye hides the photo, base pixels, and pinned glyphs, leaving pure black.

## Pinned glyphs and exact edits

Typed text, [Pencil](help:pencil) lines, [Shapes](help:shapes), pasted cells, **Set FG**, and **Set BG** pin glyphs on the base. A new [seed](help:seed) or [character choice](help:charChoice) won't swap them. **Exact edits** drawn on the base also sit above the converted art and skip [Image filters](help:image-filters).
