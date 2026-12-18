---
title: New from clipboard
group: files
summary: Create a new drawing from what you last copied.
keywords: clipboard, paste, new, copy, selection, shapes, text, picture, moebius
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/characters.md#saving-and-exporting
related: select, opening, command-list
order: 13
video: https://vimeo.com/1256011349
poster: new-from-clipboard.jpg
---
**New from clipboard** makes a new drawing sized to what you last copied, with that art inside. Run it from the [command list](help:command-list) ([[Cmd+K]]), or click **File** then **New from Clipboard** in the [desktop app](help:desktop-app). With unsaved edits, Phosphor asks first like **Close project** ([The start screen](help:start-screen)).

## What gets created

A [selection](help:selections) copied in Phosphor (this tab or another) or a block from Moebius opens on Layer 1 at that size. One [undo](help:undo) clears it. Shapes copied on [VECTOR](help:vector) open at their cell bounds on a [vector layer](help:vector-layers).

Copied plain text opens like a text file, as wide as its longest line, reading any ANSI color codes. A copied picture opens like an image file ([Opening](help:opening)).

## When it doesn't seem to work

- New from clipboard turns off in a [shared room](help:drawing-together).
- Your browser must allow clipboard reads and may ask first. If denied, Phosphor uses what you copied in this tab, or says nothing is copied.
- Selections past Phosphor's limits (300 columns, 5,000 lines, or 500,000 cells in [Dimensions](help:cols)) won't open. An [art layer](help:art-layers) copied with shapes that would grow past its limit is refused too, keeping your drawing open.
