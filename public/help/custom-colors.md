---
title: Custom colors
group: colors
summary: Edit your Custom color list by hand and import or export .hex files.
keywords: custom color list, hex, import hex, export hex, swatches, edit palette, add color
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#the-color-layer
related: palettes-page, quantize, color-picker
order: 7
---
When **Color palette** is on **Custom color list**, **This drawing** on [The Palettes page](help:palettes-page) becomes the editor. Your drawing uses only the colors in this list.

## Editing swatches

Swatches show with their hex codes. Click one to pick it. With a keyboard, all swatches share one [[Tab]] stop: arrow keys move between swatches, and [[Home]] and [[End]] jump to the first and last. Click **+** to copy the picked color to the end.

Below the swatches, the color chip and hex box edit the picked color. A typed hex code applies on [[Enter]] or leaving the box, and [[Escape]] restores the old one. Typing or pasting two or more hex colors replaces the whole list. Use the earlier and later buttons (or drag with a mouse) to reorder swatches, and **Remove** to delete one (you can't remove the last color).

## Importing, exporting, and existing art

Click **Import .hex** to load colors from a `.hex` or `.txt` file, or **Export .hex** to save a `.hex` file. Replacing the list shows a toast with **Put back**. Lists hold up to 256 colors; longer files keep the first 256 and say so.

Changing a color never rewrites your drawing. Paint and cells keep their stored colors and display the closest match in the list.

## When it doesn't seem to work

- Files over 1 MB aren't read, and files without valid colors say so.
- The editor turns off when settings lock in a [shared room](help:drawing-together).
- Any manual edit ends **Put back** from an earlier **Use this palette**.
