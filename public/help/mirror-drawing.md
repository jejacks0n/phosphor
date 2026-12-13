---
title: Mirror drawing
group: tools
summary: Mirrors what you draw across the rulers' zero lines.
keywords: mirror, mirror mode, symmetry, symmetrical, mirror drawing, alt+m, axis
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/rulers.md#mirror-mode
related: rulers-guides, hand, brush, pencil
order: 18
---
**Mirror mode** copies your strokes across the [rulers'](help:rulers-guides) zero lines. Draw one side of a face or logo, and the other side fills in.

Turn it on with [[Alt+M]] ([[Option+M]] on a Mac), **Mirror mode** in the {{more}} menu where the rulers meet, or **Mirror drawing** on the [Hand](help:hand) row. It starts off each time the app loads and isn't on the [VECTOR](help:vector) tab.

## Where the mirror lines sit

Left-to-right mirroring is always on. It sits at the top ruler's zero if moved, or down the middle of the canvas. Top-to-bottom mirroring turns on only when you move the left ruler's zero, mirroring four ways. Rulers can stay hidden; dashed axis lines mark the mirror lines and never export.

## What mirrors

[Brush](help:brush), [Pencil](help:pencil), [Eraser](help:eraser), and [Shapes](help:shapes) all mirror. So do [Blur](help:blur), [Dodge](help:dodge), [Burn](help:burn), [Paint Bucket](help:bucket), [Gradient](help:gradient), [Swap cell FG/BG](help:flip), and [plugin brushes](help:plugin-parts).

[Edit Mode](help:text), [Eyedropper](help:picker), [Select](help:select), [Magic Wand](help:wand), [Cell data](help:celldata), Hand, and [Zoom](help:zoom) don't mirror. Neither do pasting, moving a selection, Delete, or [undo](help:undo), though Undo takes back a mirrored stroke as one step.

Characters flip when mirrored, like a left corner turning into a right corner or `▌` turning into `▐`. Letters, digits, and shades stay as they are.

## When it doesn't seem to work

- With a [selection](help:selections), only selected cells change. Selecting one side blocks the other side.
- Where a stroke meets its mirror, your stroke wins and nothing lays twice.
- While typing in the ANSI view, Option+M types its character instead.
