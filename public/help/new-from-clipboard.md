---
title: New from clipboard
group: files
summary: Make a new drawing from what you last copied.
keywords: clipboard, paste, new, copy, selection, shapes, text, picture, moebius
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/characters.md#saving-and-exporting
related: select, opening, command-list
order: 13
---
**New from clipboard** makes a new drawing the size of what you last copied, with it in. Run it from the command list ([[Cmd+K]]); in the desktop app it's **File** and **New from Clipboard**. Unsaved work is asked about first, as **Close project** asks.

## What you get

- **A selection** copied in Phosphor (this tab or another), or a block copied in Moebius: a canvas its size, with the block on Layer 1. One undo takes it off again.
- **Shapes** copied on VECTOR: a canvas the size of their bounds, out to whole cells, with the shapes on a vector layer.
- **Text** copied anywhere: opened as a text file is, as wide as its widest line, with any ANSI color codes read.
- **A picture**: opened as an image is.

## When it doesn't seem to work

- It's off while you draw with others in a room.
- The browser has to allow reading the clipboard, and may ask. If it's refused, what you copied in this tab is used; with nothing copied here, a message says so.
- A selection bigger than a drawing can be (300 columns, 5,000 lines, 500,000 cells) isn't opened. Neither is a full art layer copied with shapes that would then be too big at the new drawing's corner: a message says so, and your drawing stays open.
