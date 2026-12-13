---
title: Font
group: characters
summary: The font the art is drawn in, and its size.
keywords: font, fonts, bitmap, truetype, sets, blocks, lines
related: chars, charChoice, fonts-page, font-width-charset
order: 4
video: walkthrough@3:06
chapter: Fonts
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/characters.md#the-font
---
The **Font** menu in the **Drawing** section picks the font for your art. The box beside it sets the size from 6 to 64 px. Click **Manage** to open the [Fonts page](help:fonts-page), where you load, save, and remove fonts.

## Built-in fonts

Phosphor includes IBM VGA (the default), JetBrains Mono, Unscii, and Unifont. IBM VGA, Unscii, and Unifont are 8 × 16 pixel fonts that fill one cell, so box lines and blocks join cleanly. Pixel fonts look sharpest at their own size or a whole multiple of it.

## Blocks, lines, and sets

Phosphor draws block elements and shades itself instead of pulling them from the font. A bitmap font can tell Phosphor which slots hold its blocks and carry its own [Characters](help:chars) sets.

## When it doesn't seem to work

- A typed font size applies when you press [[Enter]] or leave the field. [[Escape]] brings back the size in use.
- In a [shared room](help:drawing-together) or inside an [art layer](help:art-layers), **Manage** turns off. Open the [character palette](help:char-palette) from [Edit Mode](help:text) and switch to its **Fonts** tab instead.
- Changing the font changes how cells look, not which characters they hold.
