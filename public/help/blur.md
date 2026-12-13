---
title: Blur
group: tools
summary: Evens each spot's colors out with the ones around it.
keywords: blur, retouch, soften, strength, hardness, size
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#other-tools
related: dodge, burn, brush
order: 6
---
**Blur** ([[R]]) is one of the Retouch tools, with Dodge and Burn. It's a soft round brush, like the Brush, that changes colors instead of laying your own. Blur evens each spot out with the ones around it.

## How it works

- **Size** and **Hardness** work as the Brush's. **Strength** is how far one stroke goes; going over a spot again in the same stroke adds nothing, so stroke again to go further.
- It changes colors, never characters.
- On a drawing layer it changes only what that layer holds. On the base it changes the picture's colors as they show.
- With a selection, it stays inside it. A stroke is one undo step.

## When it doesn't seem to work

- On a drawing layer, where the layer has nothing, nothing changes.
- You can't retouch a hidden layer.
