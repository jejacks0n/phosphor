---
title: Text (.txt, .asc, .nfo, .diz)
group: files
summary: Export the glyphs alone as plain text.
keywords: text, txt, asc, nfo, diz, ascii, plain text, export, monochrome ascii
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/characters.md#saving-txt
related: export, export-ansi, terminal-looks-wrong
order: 4
---
**ASCII** in the [Export](help:export) dialog writes plain text. It saves one line per row, padded to the grid width. There are no colors, escape codes, or SAUCE records, so it opens anywhere text works. [Monochrome ASCII](help:renderStyle) art opens on this format by default.

## File endings and encoding

The menu beside **File name** picks `.txt`, `.asc`, `.nfo`, or `.diz`. All four save the same plain text. Typing an ending like `FILE_ID.DIZ` selects it for you, and the choice resets next time.

The file saves as UTF-8, keeping glyphs like `░`, `█`, and box lines. [Two-column characters](help:two-column) write once.

## Colors and reopening

Only glyphs are written. Solid background cells with no glyph become spaces. The dialog warns if your art has colors; export [ANS or UTF-8 ANS](help:export-ansi) to keep them. Phosphor [opens](help:opening) these files again as text art at their saved width.
