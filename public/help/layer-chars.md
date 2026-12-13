---
title: Layer characters
group: layers
summary: Each layer has its own settings for how it turns into characters.
keywords: layer characters, choose characters, character set, seed, solids, pattern light, dither, layer settings
video: walkthrough@7:35
chapter: Every layer has its own characters
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/characters.md#each-layers-own-character-settings
related: layers, merging, charChoice
order: 6
---
Each layer has its own **Choose characters**, **Characters** set, **Character seed**, **Solids**, **Pattern light** and, for the base and vector layers with a palette, **Dither style** and **Dither**.

## What it changes

A change in the Layer section changes only how the picked layer's paint, picture or shapes become characters. The **Art style** and the **Color palette** belong to the whole drawing. New layers start with the picked layer's settings.

## When it doesn't seem to work

- Where a layer's settings differ from the base's, a seam can show where its cells meet the ones under it.
- Merging a layer with paint or shapes into a layer with other settings asks first, since some characters may change.
- A drawing layer has no Dither: paint is never dithered.
- An artist in a room can't change them; only the host does.
