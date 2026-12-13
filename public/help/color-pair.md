---
title: Foreground and background colors
group: colors
summary: The two color chips beside the tools: what paint and typing use, swapping them, None, and Recent.
keywords: color pair, foreground, background, fg, bg, swap, none, recent colors, chips
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#color-keys
related: color-picker, quantize, palettes
order: 4
---
The two chips beside the tools are the **foreground** (the front one) and the **background** (the one behind it). The foreground is the color of paint, shapes, lines and the characters you type. The background is what shows behind a typed character. Press a chip to open the color layer on that color's picker: see [The color picker](help:color-picker).

A chip shows its color as the drawing shows it, after the sliders and the palette. In the ANSI view in Monochrome ASCII, where nothing shows in color, it shows the gray its color acts as. On VECTOR the chips are the selected shape's Fill and Stroke.

## Swapping

**Swap** in the picker, **X**, or [[Shift+Cmd+X]] ([[Shift+Ctrl+X]] on Windows and Linux) swaps the two. While you type in Edit Mode, plain X types, so use the chord.

## None

Either chip can be **None**, drawn as a checkerboard with a slash. None leaves what's already there: typing, line boxes and the Paint Bucket's **Cells** keep the cell's own color on that side. The Brush, the Pencil's paint and the Paint Bucket's **Normal** paint in the foreground, so with it None they paint nothing and say why.

## Recent

The last 12 colors you picked sit at the foot of the picker, newest first. With a palette, **Recent** keeps palette colors.

## Keys

- [[Alt+F]] opens the picker on the foreground and [[Alt+B]] on the background.
- [[Alt+U]] takes the colors of the cell under the pointer, as the Eyedropper does.
- **Ctrl** with the up and down arrow keys steps the foreground through the palette, and with left and right the background. On a Mac, hold **Ctrl+Option**.

## When it doesn't seem to work

- A Brush stroke that paints nothing usually means the foreground is **None**.
- The color steps don't work in Monochrome ASCII, which has no colors, or in the middle of a stroke.
