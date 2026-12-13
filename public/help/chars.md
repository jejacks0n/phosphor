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
The **Characters** field holds the characters used to convert images. In ANSI the converter chooses them randomly; in ASCII it maps them from dark to bright. ANSI and the ASCII styles keep separate sets. The field's menu has presets, and a bitmap font's own sets first.

## Repeats

Repeating a character makes it appear more often. Best match and By shape ignore repeated characters.

## Two-column characters

Only single-column characters are used when converting; two-column ones in your set are skipped.

## Each layer has its own

Each layer has its own set. A change in the Layer section changes only how that layer's paint, picture or shapes become characters.

## When it doesn't seem to work

- Typed cells and pinned characters are never changed by the converter, whatever the set.
- A set with one character gives every cell that character.
