---
title: SAUCE
group: files
summary: The record at the end of an ANSI file: title, author, group, date, comments, font and more.
keywords: sauce, metadata, title, author, group, date, comments, font name, letter spacing, ice colors, 16colo.rs
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/characters.md#sauce-metadata
related: export-ansi, export-xbin, ice-colors, export-ansimation, font-width-charset
order: 14
---
SAUCE is a record at the end of an ANSI file that tells archives and viewers about the art. The **SAUCE** tab holds what goes in it: **Title** (35 characters), **Author** (20), **Group** (20), **Date**, **Comments**, and under **For other viewers**, **Font name**, **Letter spacing** and **iCE colors**. It's saved with the project.

## Where it goes

[ANS and UTF-8 ANS](help:export-ansi), [XBin](help:export-xbin), BinaryText and the [Animated ANS](help:export-ansimation) files end with it. **Include SAUCE** in the Export dialog is checked each time it opens; unchecked, the file ends with the art alone. A BinaryText file always has one, since its width is only there. Plain text, PNG, GIF, video and Cast have none.

## The fields

- **Date** is YYYYMMDD, like 19961113. Left empty it's the day you export.
- **Comments** are lines of up to 64 characters, and a record holds 255 lines. The tab counts them ("128 of 255 SAUCE lines") and says from which line comments won't be in the file; the Export dialog says it again.
- **Font name** offers SAUCE's own names as you type (IBM VGA, Amiga Topaz and others), and any name can be typed. Using a library font that has a SAUCE name sets it.
- **Letter spacing** (**Not set**, **8px** or **9px**) and **Font name** tell other viewers how to show the file. Your own view keeps your display font; with a bitmap font, Letter spacing is the width it's drawn at.
- [iCE colors](help:ice-colors): the checkbox under them.

A counter beside a field shows how many characters fit. Control characters (tab, ESC) can't be in SAUCE and are left out. A character CP437 lacks is replaced, and the Export dialog lists what.

## New and opened drawings

A new drawing starts with an empty tab. A converted image or blank canvas also gets Phosphor's own first comment lines. A file you opened keeps its record, changed only where you changed it.

## When it doesn't seem to work

- In a room, the host's SAUCE is the one in use; an artist's fields are off.
- iCE colors is off outside a 16-color drawing ("Only for 16-color drawings").
