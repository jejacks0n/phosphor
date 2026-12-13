---
title: The Fonts page
group: characters
summary: Load, pick, and remove fonts, browse the library, and map blocks, lines, and sets.
keywords: fonts page, manage, library, bitmap font, truetype, load, favorites, filters, blocks, lines, sets, f01
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/characters.md#the-fonts-page
related: font, font-width-charset, char-palette, chars
order: 6
---
Click **Manage** beside [Font](help:font) to open the **Fonts** tab of the [character palette](help:char-palette) layer. The list sits on the left, and the picked font's details sit on the right. Clicking a row only previews it; nothing changes in your drawing until you click **Use this font**. Use **Up** and **Down** arrows to move through the list.

## The font list

Click **+ Load** to load a bitmap font (`.F01` to `.F32`, or a 16 × 16 PNG sheet) or a monospaced TrueType, OpenType, or WOFF font. Loaded fonts switch in right away, except in someone else's room.

The list groups **In use**, **Favorites** (saved in this browser), **Built-in**, and **Library**. The Library fetches thousands of bitmap fonts when opened, 100 at a time (**Show 100 more**). Type in **Filter fonts…** to search by name, or open **Filters** to filter by tags. Tags in one group widen results, while tags across groups narrow them. Click **Clear all** to reset filters.

Loaded fonts stay in your browser and never upload. A bitmap font in use saves inside the `.pho` drawing.

## The chosen font

Click any of the 256 glyph slots for a closer look. **Use this font** applies it as one [undo](help:undo) step. **Favorite** saves a library font without switching to it. Open {{more}} for **Export palettes** and **Remove**. Each font also shows its source and license. See [Font width and character set](help:font-width-charset) for bitmap font switches.

## Blocks, Lines, and Sets

Three tabs define what a font doesn't say on its own. On **Blocks**, pick a tile (Full, Lower, Upper, Left, Right, Light, Medium, or Dark) and click a slot, or drag a slot onto a tile. Click **Find blocks again** in {{more}} to detect them from pixels.

On **Lines**, click **+ New line style** to build an 11-piece box-drawing style. Once all pieces are set, it appears under [Draw with](help:draw-with). Click **Hide** to remove Single or Double lines from Draw with for that font. On **Sets**, click **+ New set** to add a preset to the [Characters](help:chars) menu, which lists font sets first.

TrueType fonts offer the same three tabs, picking characters from a grid like the character palette. Those settings save in your browser, not the drawing.

## When it doesn't seem to work

- In a [shared room](help:drawing-together), **Use this font** and **Blocks**, **Lines**, and **Sets** belong to the host.
- If a font has no **Lower** half block, [paint tools turn off](help:tool-disabled) until you assign one.
- If the library fails to load, click **Try again**; the other groups keep working.
- TrueType and OpenType fonts must be monospaced.
