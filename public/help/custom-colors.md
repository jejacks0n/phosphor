---
title: Custom colors
group: colors
summary: Edit the Custom color list by hand: add, move and remove colors, and import or export a .hex file.
keywords: custom color list, hex, import hex, export hex, swatches, edit palette, add color
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#the-color-layer
related: palettes-page, quantize, color-picker
order: 7
---
With **Color palette** on **Custom color list**, **This drawing** on the Palettes page is the list's editor. The drawing uses only these colors. See [The Palettes page](help:palettes-page) to find it.

## Editing

- The colors show as large swatches with their hex. Press one to pick it. With the keyboard, the swatches are one [[Tab]] stop: the arrow keys pick the one before, after, or a row away, and [[Home]] and [[End]] the first and last.
- **+** adds a copy of the picked color at the end.
- Under the swatches, the color chip (the system color picker) and the hex field change the picked color. A hex takes effect on [[Enter]] or leaving the field, and [[Escape]] puts back the one in use.
- The earlier and later buttons move the picked color, and **Remove** deletes it (the last color can't go). With a mouse, a swatch can also be dragged to a new place.
- A list of two or more colors typed or pasted into the hex field replaces every color.

## Import and Export

**Import .hex** replaces the list with the colors of a `.hex` or `.txt` file. **Export .hex** saves the list as a `.hex` file. Each replacement says so in a toast with **Put back**. A list keeps at most 256 colors; a longer one is cut to its first 256, and the toast says so.

## What changing a color does

Nothing drawn is rewritten: paint and cells keep their colors and show as the nearest color in the list.

## When it doesn't seem to work

- A file over 1 MB isn't read, and one with no colors in it says so.
- The editor is off while the settings are locked in a room.
- Any hand edit ends **Put back** for an earlier Use.
