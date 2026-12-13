---
title: Mirror drawing
group: tools
summary: Draws what you draw on one side of the rulers' zeros again on the other.
keywords: mirror, mirror mode, symmetry, symmetrical, mirror drawing, alt+m, axis
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/rulers.md#mirror-mode
related: rulers-guides, hand, brush, pencil
order: 18
---
**Mirror mode** draws your strokes again on the other side of the rulers' zeros, so a logo, banner or face comes out symmetrical while you draw half of it. Turn it on with [[Alt+M]] ([[Option+M]] on a Mac), **Mirror mode** in the **⋯** menu where the rulers meet, or **Mirror drawing** on the Hand's row. It's off each time the app loads, and not on the VECTOR tab.

## Where the lines are

- Left to right is always on: at the top ruler's zero if you've moved it, otherwise down the middle of the drawing.
- Top to bottom is on only when you've moved the left ruler's zero, and then it's at that zero. Strokes are then drawn four ways.
- The rulers needn't be showing. While mirror mode is on, the ANSI view draws each axis as a thin dashed line, which is never part of the art or exported.

## What mirrors

Brush, Pencil, Eraser, Shapes, Blur, Dodge, Burn, Paint Bucket, Gradient, Swap cell FG/BG and a plugin's brushes. Edit Mode, the Eyedropper, Select, the Magic Wand, Cell data, Hand and Zoom don't, and neither do pasting, moving a selection, Delete or undo. Undo takes a mirrored stroke back as one step.

Characters turn as a flip turns them: a right-hand corner for a left-hand one, ▌ for ▐. Letters, digits and shades stay as they are.

## When it doesn't seem to work

- With a selection, only the selected cells change, so with one side selected nothing lands on the other.
- Where a stroke meets its mirror, the stroke wins and nothing is laid twice.
- While you type in the ANSI view, Option+M types its character instead.
