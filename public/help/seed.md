---
title: Character seed
group: sliders
summary: Makes Random character placement repeatable.
keywords: seed, random, shuffle, characters
related: chars, charChoice
order: 20
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/characters.md#how-the-converter-picks-characters
---
The **Character seed** controls random character placement in ANSI mode: the same seed gives the same pattern. **Generate new seed** (the dice button) shuffles the characters.

## When it doesn't seem to work

- The seed shows only with **Random** (see [Choose characters](help:charChoice)), and only when your set has more than one character.
- Typed cells and pinned characters aren't changed by a new seed.

## Undo

Generating a seed, or typing one, is an undo step on the layer it belongs to.
