---
title: ANS and UTF-8 ANS
group: files
summary: Export as an ANSI file: classic .ans (CP437) or Unicode .utf8ans.
keywords: ans, ansi, utf8ans, cp437, export, bbs, terminal, sauce, replacements, characters
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/characters.md#saving-utf8ans-and-ans
related: export, sauce, ice-colors, palettes, export-ansimation, terminal-looks-wrong
order: 3
---
**ANS** (`.ans`) and **UTF-8 ANS** (`.utf8ans`) in the [Export](help:export) dialog write the art as an ANSI file: characters and color codes, a line per row.

## Which one

- **UTF-8 ANS** keeps every character, for modern terminals and viewers. A two-column character is written once, so the rows still line up.
- **ANS** is classic DOS CP437, for BBS systems and vintage viewers, which can't hold most Unicode characters. Each character it lacks becomes its closest lookalike, or `?`. The dialog lists every one, what it becomes and how many cells use it. Export UTF-8 ANS to keep them all.

## Colors

They're written as the **Color palette** says: CGA as the 16 classic colors, VGA as 256-color codes, and any other palette as 24-bit codes. A file you opened keeps the palette it came with.

Bright backgrounds in a CGA `.ans` are written as blink, unless [iCE colors](help:ice-colors) is on. A `.utf8ans` has no blink: those cells come out steady, with a bright background, and the dialog says so.

## SAUCE

Both end with a [SAUCE](help:sauce) record: title, author, font and more. **Include SAUCE** is checked each time the dialog opens; unchecked, the file ends with the art, and other viewers lose its title, author, width and font.

## Seeing it

Print a `.utf8ans` in a terminal with `cat`. A drawing wider than the terminal wraps.
