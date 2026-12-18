---
title: Draw with
group: tools
summary: What Pencil, Brush, Shapes, and Paint Bucket put into cells.
keywords: draw with, colors only, half-block, single line, double line, ink only, shade, full-block, character, cells, fill, next, previous, d key
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#draw-with
related: pencil, brush, shapes, bucket
order: 21
video: https://vimeo.com/1256011312
poster: draw-with.jpg
---
In the [ANSI](help:renderStyle) view, [Pencil](help:pencil), [Brush](help:brush), and [Shapes](help:shapes) show a **Draw with** menu in their options row. The [Paint Bucket](help:bucket) calls this menu **Fill**. Press [[D]] for the next choice or [[Shift+D]] for the previous one, or pick one from the [command list](help:command-list).

## The choices

- **Colors only** (the default) paints over each cell's own character, leaving the character visible.
- **Half-block** (Pencil, Brush, Shapes) turns each cell into `▄` and colors its two halves for clean half-block edges.
- **Single line** and **Double line** (Pencil, Shapes) draw box-drawing lines in your foreground color. With **Connect** on, Pencil lines join any lines they cross. A bitmap font with its own line styles adds them here.
- **Ink only** (Pencil, Brush) recolors visible characters to your foreground color and leaves spaces alone. It isn't offered in Monochrome ASCII.
- **Shade** (Pencil, Brush) steps cells through shade blocks (`░`, `▒`, `▓`, `█`). Choose **Darker** or **Lighter** in the options row to pick the direction.
- **Full-block** and **Character** (Shapes) fill with `█` or with a character you choose.
- **Cells** (Paint Bucket's **Fill**) replaces whole cells with your chosen colors and character.

## When it doesn't seem to work

- **Shade** turns off if the font is missing a shade block, and tells you which one. Add it on the [Fonts page](help:fonts-page).
- With **Shade** or **Ink only**, each cell takes a full step or none, so Opacity, Flow, Hardness, and Build up hide.
- Without [iCE colors](help:ice-colors), a shade on a bright background blinks.
