---
title: The Fonts page
group: characters
summary: Load, choose and remove fonts, browse the font library, and set a font's blocks, lines and sets.
keywords: fonts page, manage, library, bitmap font, truetype, load, favorites, filters, blocks, lines, sets, f01
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/characters.md#the-fonts-page
related: font, font-width-charset, char-palette, chars
order: 6
---
**Manage** beside the Font field opens the **Fonts** tab of the character palette layer. It has a list on the left and the chosen font on the right. Choosing a row only shows it: nothing changes in the drawing until you press **Use this font**. The up and down arrow keys move through the list.

## The list

- **+ Load** loads a bitmap font (`.F01` to `.F32`, or a PNG sheet of 16 by 16 characters) or a monospaced TrueType, OpenType or WOFF font. It's put to use at once, except in someone else's room.
- **In use**, **Favorites** (fonts kept in this browser) and **Built-in** (Phosphor's four), then **Library**: a few thousand bitmap fonts, fetched when the page opens, 100 at a time (**Show 100 more**). **Filter fonts…** searches names.
- The **Filters** column (the button beside the search) narrows the library by tags: Machine, Shape, Characters, Collection and Other. Tags in one group widen, tags in different groups narrow. **Clear all** drops them.

Loaded fonts stay in this browser and are never uploaded. A bitmap font in use is saved with the drawing.

## The chosen font

Its 256 slots are drawn in the font (click one for a closer look). **Use this font** is one undo step. **Favorite** keeps a library font without using it. The **…** menu has **Export palettes** and **Remove**. Each font shows where it came from and its license.

## Blocks, Lines and Sets

Three tabs set up what the font can't say by itself:

- **Blocks**: which slot draws each of the eight blocks (Full, Lower, Upper, Left, Right, Light, Medium, Dark). Pick a tile, then click a slot, or drag a slot onto a tile. **Find blocks again** in the **…** menu finds them from the font's pixels.
- **Lines**: **+ New line style** makes a style of eleven box-drawing pieces. Once every piece is set, it's offered under **Draw with**. **Hide** takes Single or Double out of **Draw with** for this font.
- **Sets**: **+ New set** makes a character set for the **Characters** field's menu, which lists the font's sets first.

A TrueType font has the same three, picking any character from a pane like the character palette instead of a slot. Those are kept in this browser, not the drawing.

## When it doesn't seem to work

- In someone else's room **Use this font** and the blocks, lines and sets are off; only the host changes them.
- A font with no lower half block can't hold paint: the paint tools are off until you set its **Lower** block.
- If the library can't load, it says so with **Try again**; the other groups still work.
- TrueType fonts must be monospaced.
