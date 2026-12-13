---
title: Character palettes
group: characters
summary: The F1 to F12 strip, the palette layer, and palettes of characters of your own.
keywords: character palette, f keys, f1, strip, yours, palettes, glyphs, tie to font, import, export
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/characters.md#palettes-that-belong-to-a-font
related: fonts-page, text, two-column
order: 8
---
A character palette is twelve characters, **F1** to **F12**. The strip under the toolbar shows the active one; press a key on it, or the function key in Edit Mode, to type that character. The strip's previous and next buttons (or **Ctrl+,** and **Ctrl+.** in Edit Mode) change palette. The Character palettes button on the strip opens the layer, which has two tabs, **Palettes** and **Fonts** ([The Fonts page](help:fonts-page)).

## The list

A palette tied to the font in use comes first, then **Yours**, then **Built-in**, then **For fonts not loaded** (folded). **Filter palettes…** narrows them and each group folds on its title. The **…** beside **Yours** has **New palette**, **Import** and **Export**.

## Editing

**Edit** grows the layer into the editor. Built-in palettes are locked: the first edit makes your own copy. Press a slot to aim at it, then click a character below (**CP437**, **Unicode** by block, **In this drawing**, **Recent**, or paste characters into the find field), or drag one onto a slot. Press **×** on a slot to clear it. **Ctrl+Shift+F1** to **F12** in Edit Mode puts the character under the cursor on that slot.

Beside the name, **Any font** or **For font name** says what the palette belongs to; its menu has **Tie to** the font in use or **Use with any font**. Palettes tied to a font show only while it's in use. The **…** menu has **Duplicate**, **Export** and **Delete** (for your own).

## Files

**Export** writes a `.palettes.json` file and **Import** adds the palettes in one, with a name you already have becoming "(custom)".

## When it doesn't seem to work

- A character that doesn't fit one cell can't go in a slot, and a character not in CP437 shows a **UTF-8** badge: a `.ans` export substitutes it.
- With a bitmap font, a slot whose own character is a block drawn from another slot can't take a character.
