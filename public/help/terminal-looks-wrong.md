---
title: Art looks wrong in a terminal
group: why
summary: Why block art can fall apart or shift in someone else's terminal, and what isn't the file's fault.
keywords: terminal, ambiguous width, emoji, wrong, misaligned, fonts, viewer, blocks
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/characters.md#when-art-looks-wrong-in-someones-terminal
related: two-column, font, ice-colors
order: 7
---
Phosphor arranges text as modern UTF-8 terminals do, so an exported `.utf8ans` file should look the same there as in the editor. When it doesn't, the cause is usually the viewer.

## Block art falls apart

Some characters, the block elements among them, are "ambiguous width" in Unicode. Most terminals show them one column wide, and so does Phosphor. A terminal set to show ambiguous characters as wide (an option in many terminals, and sometimes the default for Chinese, Japanese or Korean setups) draws them two columns wide. That's the viewer's setting, not the file.

## Newer emoji

Terminals differ on some newer emoji. Phosphor follows current Unicode, as recent terminals do.

## Very wide characters

A character that draws wider than its column (such as `﷽`) gets one column, and its shape covers the cells after it. Phosphor measures how far it reaches in your display font, so a terminal with other fonts can draw it a little wider or narrower.

## The font

A TrueType or built-in font changes how the art looks in Phosphor, not what's saved or exported. A terminal or viewer draws the file in its own font. A bitmap font is saved in the project and written into an XBin export.

## Blinking backgrounds

With iCE colors off, bright backgrounds are written as blink, as on DOS: see [iCE colors](help:ice-colors).
