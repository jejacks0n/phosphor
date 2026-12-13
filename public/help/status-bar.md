---
title: The status bar
group: start
summary: The readout under the art: layer, cell under the cursor, zoom and display switches.
keywords: status bar, layer name, colors, zoom, reset zoom, overwrite, dom, canvas, ice, smooth, hex, col row
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#other-tools
related: zoom, ice-colors, typing-modes, picker, select
order: 6
---
The bar under the ANSI and VECTOR views starts with the name of the selected layer, so a folded panel or a phone still says which one you're on. Then it follows the tool.

## The readout

- **Edit Mode** shows the cursor's column and row, and the character, **FG** and **BG** of its cell, with whether each comes from the edit layer or the base.
- **Select** shows the selection's size and place.
- The **Eyedropper** shows its last pick and where each color came from.
- On the right, a hint says what a held key does with the tool: [[Space]] pans, and [[Shift]] or [[Alt]] change selections, picks and lines.

When it's too narrow for everything, the hex codes go first (hover a swatch for its code), then the readout wraps a group at a time.

## The buttons

- A zoom percentage shows away from 100%; press it to go back to 100%. See [Zoom](help:zoom).
- **Overwrite**, **Insert** or **Partial** shows in Edit Mode; press it to go to the next ([Overwrite, Insert and Partial](help:typing-modes)).
- **Canvas** or **DOM** switches how the ANSI view is drawn. The button names what you'd switch to; DOM is experimental.
- **iCE** (lit while on) is the SAUCE tab's iCE colors switch: see [iCE colors](help:ice-colors).
- **Smooth** (lit while on) draws text with anti-aliased edges; off gives sharp pixel edges.

## When it doesn't seem to work

- **iCE** shows only in a 16-color drawing, and in a room it's the host's.
