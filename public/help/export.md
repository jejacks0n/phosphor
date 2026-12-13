---
title: Export
group: files
summary: The Export dialog: pick a format, name the file, and write the art as it shows.
keywords: export, formats, still, animated, download, share, file name, palette, plugin format
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/characters.md#saving-and-exporting
related: saving, export-ansi, export-text, export-xbin, export-png, export-gif, export-mp4, export-ansimation, export-cast, sauce, plugins, terminal-looks-wrong, export-refused
order: 2
---
**Export…** at the top of the settings panel ([[Cmd+E]]) opens the **Export** dialog. The formats are in a list on the left, in two groups, and what the picked one does is on the right, with the **File name** and the **Export** button under it.

## What's written

The art as the ANSI view shows it now: every layer that shows, and none that are hidden. A still format writes the frame you're on. The name starts as the drawing's name with the date and time, so each export is a new file; type over it for another. Whatever you type becomes the drawing's name.

## The formats

- **Still**: [ANS and UTF-8 ANS](help:export-ansi), [ASCII](help:export-text) (plain text), [XBin](help:export-xbin), [BinaryText](help:export-xbin) and [PNG](help:export-png), then any format a [plugin](help:plugins) adds, marked **PLUGIN**.
- **Animated**: [GIF](help:export-gif), [Video](help:export-mp4), [Animated ANS and Animated UTF-8 ANS](help:export-ansimation) and [Cast](help:export-cast). They're off until Animate is on and the drawing has more than one frame.

It opens on the format that holds what the art style shows: ASCII for a Monochrome ASCII drawing, ANS for the others, GIF for a movie. The command list's **Export .png** and the others open it on that format.

## Share

For PNG, GIF and Video, where your browser has a share sheet that takes files (phones, Safari, and Chrome and Edge on most computers), **Share** sends the file there instead of downloading it. A long GIF or video can take longer than the browser allows after a tap; then **Share now** sends it with your next tap.

## When it doesn't seem to work

- **Export** is off when the format can't hold the drawing's colors, and the dialog says what to pick: XBin holds 16 colors, BinaryText the 16 CGA colors, and a plugin's format what it says. Change the **Color palette**, then export.
- The animated formats are grayed with Animate off or a single frame. A still drawing in which something blinks still has GIF.
- The dialog warns when a format will change the drawing: characters an `.ans` can't hold, colors a text file leaves out, blinking cells made steady, a plugin filter or solver that isn't running.
