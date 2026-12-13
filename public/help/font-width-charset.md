---
title: Font width and character set
group: characters
summary: Display width for narrow bitmap fonts, and CP437 or Latin-1 for what a character's byte means.
keywords: display width, 7 wide, 8, 9, letter spacing, character set, cp437, latin-1, amiga, topaz
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/characters.md#bitmap-fonts
related: fonts-page, font
order: 7
---
On the **Fonts** page, a bitmap font's details have two switches beside **Use this font**: **Display width** and **Character set**.

## Display width

A font can be drawn at its own width (4 to 7 pixels, for a narrow font), at **8** or at **9**. On the drawing's font the switch redraws the cells at that width as one undo step, moving nothing, and sets Letter spacing on the SAUCE tab to match for 8 and 9. Choosing a narrow font asks "CM-7X7 is 7 pixels wide." with **Draw it 7 wide** and **Keep it 8 wide**, and remembers your answer.

At 9, the ninth column repeats the eighth for lines and blocks so they still join, and is blank for other characters, as on a VGA display. A width under 8 shows a warning: only Phosphor supports it, and it's exported as 8.

## Character set

A bitmap font is in **CP437** (the PC's) or **Latin-1** (as the Amiga's fonts are, such as Topaz and MicroKnight). It's guessed from the font's name. A cell holds a byte, so the switch changes no cell and no glyph: an Amiga `.ans` opens, shows and saves byte for byte in either.

What it changes is what text means. In a Latin-1 font, typed or pasted text, a `.utf8ans` or `.txt` you open, and the character palette's Unicode characters go in at Latin-1's bytes (é at E9). A character Latin-1 has no byte for becomes its ASCII lookalike or a space. The text exports write Latin-1's characters back.

## When it doesn't seem to work

- Both switches are off in someone else's room.
- A Latin-1 font's slots where CP437 keeps the shades and blocks hold other letters, so no block is found there; on the **Blocks** tab you can still put one in any slot.
- Switching fonts keeps each cell's byte, so a cell may show another glyph.
