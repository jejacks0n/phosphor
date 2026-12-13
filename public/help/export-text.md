---
title: Text (.txt, .asc, .nfo, .diz)
group: files
summary: Export the characters alone as plain text.
keywords: text, txt, asc, nfo, diz, ascii, plain text, export, monochrome ascii
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/characters.md#saving-txt
related: export, export-ansi, terminal-looks-wrong
order: 4
---
**ASCII** in the [Export](help:export) dialog writes plain text: the characters as they show, a line per row, every line as wide as the grid. It has no colors, escape codes or SAUCE record, so it goes anywhere text does. It's what a Monochrome ASCII drawing is, and the dialog opens on it for one.

## The file's ending

The extension beside the **File name** is a menu: `.txt`, `.asc`, `.nfo` or `.diz`. They're the same text under another name. Typing a name that ends in one of them (`FILE_ID.DIZ`) picks it. The choice isn't remembered for the next export.

## What it leaves out

Only the characters are written, so a cell that shows a color and no character (a solid block of background) is a space. The dialog says so on a drawing with colors: export ANS or UTF-8 ANS to keep them.

The file is UTF-8, so `░`, `█` and box-drawing lines are kept. A two-column character is written once.

## Opening it again

Phosphor opens these as text art, at the size they were exported.
