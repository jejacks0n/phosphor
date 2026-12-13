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
The **Font** dropdown in the Drawing section sets the font the art is drawn in, and the size field beside it sets its size (6 to 64 px). **Manage** opens the Fonts page, where fonts are loaded, saved and removed.

## Built-in fonts

IBM VGA (the default), JetBrains Mono, Unscii and Unifont. The first, Unscii and Unifont are 8×16 pixel fonts that share one cell, so box drawing and blocks line up. Pixel fonts look sharpest at their own size or a whole multiple of it.

## Blocks, lines and sets

Block elements and shades are drawn by Phosphor itself, not from the font. A bitmap font can say which of its slots draw the blocks, and carry character sets of its own.

## When it doesn't seem to work

- Typing a size takes effect on **Enter** or leaving the field; **Escape** puts back the one in use.
- In someone else's room, or inside an art layer, the Font field's **Manage** is off. Use the Type tool's palette button and the layer's **Fonts** tab.
- Changing the font changes how the cells look, not which characters they hold.
