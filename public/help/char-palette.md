---
title: Character palettes
group: characters
summary: The F1 to F12 strip, the palette layer, and custom glyph palettes.
keywords: character palette, f keys, f1, strip, yours, palettes, glyphs, tie to font, import, export
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/characters.md#palettes-that-belong-to-a-font
related: fonts-page, text, two-column
order: 8
---
A character palette holds twelve characters, **F1** to **F12**. The strip under the toolbar shows the active palette. Click a key on the strip, or press that function key in [Edit Mode](help:text), to type it. Use the strip's arrows (or [[Ctrl+,]] and [[Ctrl+.]] in Edit Mode) to switch palettes. Click {{char-palette}} on the strip to open the layer, which has **Palettes** and **Fonts** tabs ([The Fonts page](help:fonts-page)).

## The palette list

Palettes tied to the active [font](help:font) appear first. Next come **Yours**, **Built-in**, and **For fonts not loaded** (folded). Type in **Filter palettes…** to narrow the list, or click a group title to fold it. Click {{more}} beside **Yours** for **New palette**, **Import**, and **Export**.

## Editing and files

Click **Edit** to expand the layer into an editor. Built-in palettes are locked, so your first edit makes a copy. Click a slot, then click a character below (**CP437**, **Unicode**, **In this drawing**, **Recent**, or paste characters into the find box), or drag a character onto a slot. Click **×** on a slot to clear it. Press [[Ctrl+Shift+F1]] to **F12** in Edit Mode to save the glyph under the cursor into that slot.

Beside the palette name, **Any font** or **For font name** shows which font it belongs to. Open that menu to **Tie to** the current font or **Use with any font**. Font-tied palettes show only when that font is active. Open {{more}} for **Duplicate**, **Export**, and **Delete** on your own palettes.

**Export** saves a `.palettes.json` file. **Import** loads palettes from one, renaming duplicates with "(custom)".

## When it doesn't seem to work

[Two-column characters](help:two-column) can't go into a slot. Non-CP437 characters show a **UTF-8** badge and convert to a stand-in in a [`.ans` export](help:export-ansi). In a [bitmap font](help:fonts-page), a slot whose own glyph is a block mapped to another slot can't take a character.
