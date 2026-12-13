---
title: When Export refuses
group: why
summary: Export is off because the format can't hold the drawing's colors, and the note says which palette to pick.
keywords: export, refused, disabled, palette, xbin, binarytext, cga, vga, plugin format, 16 colors, notes
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/plugins.md#claiming-a-file
related: export, export-xbin, palettes, plugins
order: 1
---
In the **Export** dialog, a note above the buttons says why **Export** is grayed. The format can't write the drawing's **Color palette**, and the note names the palette to pick.

## What each format holds

- **XBin** holds 16 colors: pick **CGA**, **Limited count** of 16 or fewer, or a **Custom** color list of up to 16.
- **BinaryText** holds the 16 CGA colors alone: pick **CGA**.
- A format from a [plugin](help:plugins) says what it holds: either the 16 CGA colors alone ("pick CGA as the Color palette") or the 256 VGA colors at most ("pick VGA or CGA as the Color palette"). A plugin format that holds any palette is never refused.

Change the **Color palette** in the settings panel, then export. Nothing in the drawing is changed by the refusal.

## Other notes in the dialog

A note that isn't a refusal still lets you export. It says the file will change something: blinking cells come out steady, plain text drops the colors, a plugin filter that isn't running is left out, or a plugin solver shows By shape in its place. A plugin's format may add up to four notes of its own.

## When it doesn't seem to work

- The note goes by the **Color palette** setting, not by which colors the art happens to use.
- The note is gone but Export is still off: the file name is empty, or an export is under way.
