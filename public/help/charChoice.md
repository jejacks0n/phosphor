---
title: Choose characters
group: characters
summary: How the converter picks each cell's character from your set.
keywords: choose characters, random, best match, by shape, intensity, brightness
related: chars, by-shape, seed, renderStyle
order: 2
video: walkthrough@10:54
chapter: By shape, High-res, and Solids
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/characters.md#how-the-converter-picks-characters
---
**Choose characters** sets how the converter picks each cell's character from your set. Each Art style offers its own modes:

- **ANSI**: Random, Best match, By shape.
- **Color ASCII**: By intensity, By shape.
- **Monochrome ASCII**: By brightness, By shape.

## What they do

- **Random** uses the [Character seed](help:seed).
- **By intensity** and **By brightness** pick denser characters as cells get brighter (or stronger, in Color ASCII).
- **Best match** finds the character and colors that come closest to the picture, with both colors from the palette.
- **By shape** matches character outlines to the picture's detail in each cell. See [By shape](help:by-shape).

A plugin's solver can add more, listed after these.

## When it doesn't seem to work

- Each layer has its own choice. The selected layer's is the one you're changing; pick **Base** in LAYERS for the picture's.
- Cells you typed, pasted or opened keep their characters.
- If a plugin's solver isn't available, the layer shows By shape in its place, with a note.
