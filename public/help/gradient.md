---
title: Gradient
group: tools
summary: Fills with a blend from the foreground color to the background color.
keywords: gradient, linear, spherical, blend, fill
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#other-tools
related: bucket
order: 5
---
The **Gradient** ([[Shift+G]], sharing the Paint Bucket's button) fills with a blend from your foreground color to your background color. Drag a line: the fill lands when you let go.

## Options

- **Shape** is **Linear** (the start) or **Spherical**. The tool's own key steps between them.
- The area is the Paint Bucket's: the selection if there is one, otherwise what a click where the drag starts would fill, by the same **Tolerance**, **Contiguous**, **All layers**, **Feather** and **Match**.
- Hold [[Shift]] to snap the line to steps of 45°.
- A gradient is one undo step.

## When it doesn't seem to work

- A click without a drag fills nothing.
- A drag with either color set to None fills nothing, and says why.
- [[Escape]] before you let go throws the drag away.
- With the CGA or VGA palette the blend shows in the palette's colors, banded.
