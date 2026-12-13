---
title: Font width and character set
group: characters
summary: Display width for narrow bitmap fonts, and CP437 or Latin-1 encoding.
keywords: display width, 7 wide, 8, 9, letter spacing, character set, cp437, latin-1, amiga, topaz
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/characters.md#bitmap-fonts
related: fonts-page, font
order: 7
---
On the [Fonts page](help:fonts-page), a bitmap font shows two switches beside **Use this font**: **Display width** and **Character set**.

## Display width

A font can draw at its own narrow width (4 to 7 pixels), at **8**, or at **9**. Switching width on the drawing's font redraws cells in one [undo](help:undo) step without shifting them. For 8 and 9, it also updates Letter spacing on the [SAUCE](help:sauce) tab.

Picking a narrow font asks, for example, "CM-7X7 is 7 pixels wide." Choose **Draw it 7 wide** or **Keep it 8 wide**; Phosphor remembers your choice. At 9, the ninth pixel column repeats the eighth for lines and blocks so they join, and stays blank for other glyphs. Widths under 8 show a warning because only Phosphor supports them, and they export as 8.

## Character set

A bitmap font uses **CP437** (PC) or **Latin-1** (Amiga fonts like Topaz and MicroKnight), guessed from the font name. Cells store bytes, so changing this switch changes no glyphs on screen. An Amiga `.ans` opens, shows, and saves byte for byte either way.

The switch changes how text converts to bytes. In a Latin-1 font, typed or pasted text, `.utf8ans` or `.txt` files, and Unicode glyphs from a [character palette](help:char-palette) map to Latin-1 bytes (`é` at E9). Characters outside Latin-1 become ASCII lookalikes or spaces. [Text exports](help:export-text) write Latin-1 characters back out.

## When it doesn't seem to work

- Both switches turn off when you aren't the host in a [shared room](help:drawing-together).
- In Latin-1 fonts, CP437 shade and block slots hold letters instead, so automatic detection finds no blocks. You can still assign any slot on the **Blocks** tab.
- Switching fonts keeps each cell's byte, so existing cells may show new glyphs.
