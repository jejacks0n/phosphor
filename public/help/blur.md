---
title: Blur
group: tools
summary: Evens each spot's colors out with the ones around it.
keywords: blur, retouch, soften, strength, hardness, size
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#other-tools
related: dodge, burn, brush
order: 6
---
{{blur}} **Blur** ([[R]]) is one of the Retouch tools, along with [Dodge](help:dodge) and [Burn](help:burn). Like the [Brush](help:brush), it uses a soft round tip, but it blends colors instead of painting new ones. It softens each spot by mixing it with nearby colors.

## How it works

**Size** and **Hardness** work like the Brush, and [pen pressure](help:pen-pressure) scales both size and flow. **Strength** sets how far one stroke goes. Going over the same spot in one drag adds nothing, so release and stroke again to blur more.

Blur changes colors only, never characters. On a [drawing layer](help:drawing-layers), it changes only what that layer holds. On the [base layer](help:base-layer), it blurs the image colors as they show. With a [selection](help:selections), Blur stays inside it, and each stroke is one [undo](help:undo) step.

## When it doesn't seem to work

On a drawing layer, empty spots without paint or cells won't change. You also can't retouch a [hidden layer](help:layer-actions).
