---
title: SAUCE
group: files
summary: The metadata record at the end of an ANSI file: title, author, comments, font, and more.
keywords: sauce, metadata, title, author, group, date, comments, font name, letter spacing, ice colors, 16colo.rs
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/characters.md#sauce-metadata
related: export-ansi, export-xbin, ice-colors, export-ansimation, font-width-charset
order: 14
---
SAUCE is a metadata record at the end of an ANSI file that tells viewers and archives about your art. The **SAUCE** tab holds **Title** (35 characters), **Author** (20), **Group** (20), **Date**, **Comments**, and under **For other viewers**, **Font name**, **Letter spacing**, and **iCE colors**. Projects save the whole SAUCE tab.

## Which exports include it

[ANS and UTF-8 ANS](help:export-ansi), [XBin](help:export-xbin), BinaryText, and [Animated ANS](help:export-ansimation) write a SAUCE record when **Include SAUCE** is checked in [Export](help:export) (checked each time it opens). Uncheck it to omit the record. BinaryText always includes SAUCE because it holds the width. Plain text, PNG, GIF, Video, and Cast never write SAUCE.

## The fields

**Date** uses YYYYMMDD, like `19961113`; leave it blank to use the export date. **Comments** holds up to 255 lines of 64 characters each. The tab shows the count ("128 of 255 SAUCE lines") and marks where extra lines get cut off; Export warns too.

**Font name** suggests SAUCE names like IBM VGA or Amiga Topaz as you type, or lets you type your own. Picking a library font with a SAUCE name fills it in. **Font name** and **Letter spacing** (**Not set**, **8px**, or **9px**) tell other viewers how to draw the file. Font name doesn't change your display [font](help:font), but Letter spacing is the width Phosphor draws the cells at too, so the view and PNG match what 16colo.rs shows: at **9px** each cell gets a ninth column that joins line and block characters and leaves a gap after the rest. The **8px** / **9px** button in the [status bar](help:status-bar) switches it too. With a bitmap font, Letter spacing matches its [display width](help:font-width-charset). Below sits the [iCE colors](help:ice-colors) checkbox.

Counters beside each field show character limits. Control characters like Tab or ESC are stripped, and non-CP437 characters convert as listed in Export.

## New and opened drawings

New drawings start with an empty SAUCE tab, while converted images or blank canvases start with Phosphor's default comment lines. Opened files keep their SAUCE record, updated only where you edit.

## When it doesn't seem to work

In a [shared room](help:drawing-together), SAUCE belongs to the host and stays disabled for guests. **iCE colors** turns off outside 16-color drawings ("Only for 16-color drawings").
