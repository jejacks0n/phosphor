---
title: Foreground and background colors
group: colors
summary: The two color chips beside the tools, swapping them, None, and Recent.
keywords: color pair, foreground, background, fg, bg, swap, none, recent colors, chips
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#color-keys
related: color-picker, quantize, palettes
order: 4
---
The two chips beside the tools are your **foreground** (front) and **background** (back). Foreground colors paint, shapes, lines, and typed characters. Background shows behind typed characters. Click either chip to open [The color picker](help:color-picker).

Each chip shows its color after [sliders](help:sliders) and the [palette](help:quantize) run. In [Monochrome ASCII](help:renderStyle), chips show the gray shade your color maps to. On [VECTOR](help:vector), the chips show the selected shape's [Fill and stroke](help:fill-stroke).

## Swapping and None

Click {{swap}} **Swap** in the picker, or press [[X]] or [[Shift+Cmd+X]] ([[Shift+Ctrl+X]] on Windows and Linux), to swap both colors. In [Edit Mode](help:text), plain X types, so use the chord.

Either chip can be **None**, shown as a checkerboard with a slash. None leaves existing colors alone: typing, line boxes, and the [Paint Bucket's](help:bucket) **Cells** mode keep the cell's own color on that side. The [Brush](help:brush), [Pencil](help:pencil) paint, and Paint Bucket **Normal** paint in the foreground, so if foreground is None they paint nothing and say why.

## Recent and keys

The last 12 picked colors sit at the bottom of the picker, newest first. With a palette active, **Recent** stores palette colors.

- Press [[Alt+F]] to open the foreground picker, or [[Alt+B]] for background.
- Press [[Alt+U]] to pick colors from the cell under your pointer, like the [Eyedropper](help:picker).
- Hold [[Ctrl]] with Up and Down arrows to step foreground through the palette, or Left and Right for background. On a Mac, hold [[Ctrl+Option]].

## When it doesn't seem to work

If a Brush stroke paints nothing, check if your foreground color is **None**. Palette arrow steps don't work in Monochrome ASCII or mid-stroke.
