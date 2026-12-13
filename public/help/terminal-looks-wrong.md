---
title: Art looks wrong in a terminal
group: why
summary: Why block art can fall apart or shift in someone else's terminal, and what isn't the file's fault.
keywords: terminal, ambiguous width, emoji, wrong, misaligned, fonts, viewer, blocks
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/characters.md#when-art-looks-wrong-in-someones-terminal
related: two-column, font, ice-colors
order: 7
---
Phosphor writes text just like modern UTF-8 terminals do. An exported `.utf8ans` [file](help:export-ansi) should match the editor. When block art shifts, the viewer's font or setup is usually why.

## Width mismatches and emoji

Some glyphs, like block shapes, have ambiguous width in Unicode. Phosphor and most apps draw them one cell wide. Set to wide width (common in Chinese, Japanese, or Korean setups), a terminal draws them two cells wide and breaks rows. That comes from viewer settings, not your file.

Apps also differ on newer emoji. Phosphor uses current Unicode rules like modern terminal apps ([two-column glyphs](help:two-column)).

## Overhangs, fonts, and DOS blink

Wide glyphs (like `﷽`) take one cell while their shape spills out past the edge. Phosphor checks width with your display font, so another app's font can hang slightly differently.

TrueType and built-in [fonts](help:font) change only how Phosphor draws on screen, since viewers use their own fonts. Only bitmap fonts save inside `.pho` files and [XBin exports](help:export-xbin). With [iCE colors](help:ice-colors) off, bright fills export as DOS blink codes.
