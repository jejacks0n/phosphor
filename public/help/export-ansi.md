---
title: ANS and UTF-8 ANS
group: files
summary: Export an ANSI file as classic .ans (CP437) or Unicode .utf8ans.
keywords: ans, ansi, utf8ans, cp437, export, bbs, terminal, sauce, replacements, characters
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/characters.md#saving-utf8ans-and-ans
related: export, sauce, ice-colors, palettes, export-ansimation, terminal-looks-wrong
order: 3
---
**ANS** (`.ans`) and **UTF-8 ANS** (`.utf8ans`) in the [Export](help:export) dialog write ANSI files. They save glyphs and color codes, one line per row.

## Which format to pick

**UTF-8 ANS** keeps every glyph for modern [terminals](help:terminal-looks-wrong) and viewers. [Two-column characters](help:two-column) write once so rows stay lined up.

**ANS** uses DOS CP437 for BBSes and older viewers. Glyphs missing from CP437 turn into close matches or `?`. The dialog lists each swapped glyph and its cell count. Export UTF-8 ANS to keep every glyph intact.

## Colors, SAUCE, and terminals

Colors follow your [Color palette](help:quantize). CGA writes 16 colors, VGA writes 256-color codes, and other palettes write 24-bit codes. Files you opened keep their palette. In a CGA `.ans`, bright backgrounds save as blink unless [iCE colors](help:ice-colors) is on. A `.utf8ans` file has no blink, so those cells save steady and the dialog warns you.

Both formats add a [SAUCE](help:sauce) record when **Include SAUCE** is on (checked each time you open Export). Uncheck it to end with the art alone. Print `.utf8ans` in a terminal with `cat`; art wider than the terminal wraps.
