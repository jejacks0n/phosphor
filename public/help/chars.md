---
title: Characters
group: characters
summary: The set of characters the converter picks from.
keywords: characters, set, character set, presets
related: charChoice, seed, font, by-shape, two-column
order: 1
video: walkthrough@2:37
chapter: Character sets
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/characters.md#how-the-converter-picks-characters
---
The **Characters** box holds the glyphs used to convert pictures. In ANSI, Phosphor picks them at random. In ASCII styles, it maps them from dark to bright ([Art style](help:renderStyle)). ANSI and ASCII styles keep their own sets. The menu lists a [bitmap font's](help:fonts-page) own sets first, then presets.

## Repeats and wide glyphs

Repeating a glyph makes it show up more often in Random mode. Best match and [By shape](help:by-shape) ignore repeats. [Two-column characters](help:two-column) in your set are skipped, so only single-column glyphs get picked.

## Each layer has its own

Each [layer](help:layer-chars) keeps its own set. Changing it updates only how that layer's paint, picture, or shapes turn into glyphs.

## When it doesn't seem to work

Typed cells and pinned glyphs never change when you change the set. A set with only one glyph puts that glyph in every cell.
