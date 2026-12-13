---
title: PNG
group: files
summary: Export a picture of the art in your display font.
keywords: png, image, picture, export, hard-edged, smooth, text rendering, share
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/characters.md#exporting-png
related: export, export-gif, pho-files
order: 6
---
**PNG** in the [Export](help:export) dialog writes a picture of the art as the ANSI view draws it, in your display font, at one pixel per font pixel. It's the frame showing, with or without Animate.

## Text rendering

Pick how the text is drawn, whatever the status bar's **Smooth** is set to:

- **Hard-edged** (picked first): sharp pixel characters using only the drawing's palette colors. The smallest file.
- **Smooth**: anti-aliased characters, as the ANSI view draws them with Smooth on. The shading adds colors, so the file is larger.

The choice changes nothing else and isn't remembered.

## Blinking cells

A cell that blinks in the ANSI view ([iCE colors](help:ice-colors) off) is drawn steady, with its bright background. To share the blink, export a GIF.

## Share

Where your browser has a share sheet, **Share** sends the picture there instead of downloading it.
