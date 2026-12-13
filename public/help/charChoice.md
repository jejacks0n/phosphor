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
**Choose characters** sets how Phosphor picks each cell's character from your [Characters](help:chars) set. Each [Art style](help:renderStyle) offers its own modes. ANSI offers **Random**, **Best match**, and **By shape**. [Color ASCII](help:ascii-colors) offers **By intensity** and **By shape**, while Monochrome ASCII offers **By brightness** and **By shape**.

## How the modes work

**Random** places characters using the [Character seed](help:seed). **By intensity** and **By brightness** pick denser characters for stronger or brighter cells.

**Best match** finds the character and [palette](help:quantize) colors closest to each cell. [By shape](help:by-shape) matches character outlines to image detail inside each cell. [Plugin solvers](help:plugin-parts) appear after these built-in choices.

## When it doesn't seem to work

- Each [layer](help:layer-chars) keeps its own choice. Pick **Base** in [LAYERS](help:layers) to change the picture's mode.
- Cells you typed, pasted, or opened keep their characters.
- If a plugin solver isn't ready, the layer falls back to **By shape** and shows a warning note.
