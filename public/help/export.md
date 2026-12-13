---
title: Export
group: files
summary: Pick a format, name the file, and export your art.
keywords: export, formats, still, animated, download, share, file name, palette, plugin format
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/characters.md#saving-and-exporting
related: saving, export-ansi, export-text, export-xbin, export-png, export-gif, export-mp4, export-ansimation, export-cast, sauce, plugins, terminal-looks-wrong, export-refused
order: 2
---
Click **Export…** ([[Cmd+E]]) at the top of the settings panel to open the **Export** dialog. Pick a format on the left, check its options on the right, set **File name**, and click **Export**.

## What gets exported

Phosphor exports the art shown in the [ANSI](help:renderStyle) view. It includes visible layers and skips hidden ones. Still formats save the frame shown now. The file name starts with the project name plus date and time so files don't clash. Typing a new name updates the project name too.

## Still and animated formats

**Still** holds [ANS and UTF-8 ANS](help:export-ansi), [ASCII](help:export-text), [XBin](help:export-xbin), [BinaryText](help:export-xbin), and [PNG](help:export-png). Any [plugin formats](help:plugins) follow, marked **PLUGIN**. **Animated** holds [GIF](help:export-gif), [Video](help:export-mp4), [Animated ANS and Animated UTF-8 ANS](help:export-ansimation), and [Cast](help:export-cast).

The dialog picks the format that fits your art style. Monochrome ASCII opens on ASCII, other stills open on ANS, and [movies](help:animation) open on GIF. Commands like **Export .png** in the [command list](help:command-list) jump right to that format.

## Share

On phones, Safari, and desktop Chrome or Edge, **Share** shows for PNG, GIF, and Video. It sends the file to your share sheet instead of saving a download. If a long GIF or video takes past the browser's tap window, click **Share now** to send it on your next tap.

## When it doesn't seem to work

- **Export** turns off when the format can't hold your colors. XBin holds 16 colors, BinaryText needs the 16 CGA colors, and plugins list their own rules. Switch [Color palette](help:quantize) and try again ([When Export refuses](help:export-refused)).
- Animated formats turn off when Animate is off or with one frame. A still with blinking cells ([iCE colors](help:ice-colors) off) still enables GIF.
- The dialog warns when an export alters your art, like swapped glyphs, dropped colors, steady blinks, or inactive plugins.
