---
title: Resetting sliders
group: sliders
summary: Put one section's sliders, or every slider, back to where a new drawing starts them.
keywords: reset, reset all sliders, defaults, sliders, transforms, adjustments, image filters, undo
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#the-sliders-and-undo
related: sliders, nothing-changed, image-filters, command-list
order: 21
---
## Reset, beside a section's title

**Transforms**, **Adjustments** and **Image filters** each have a **Reset** beside their title that puts that section's sliders back to their defaults, Threshold's and Edges' colors with them. Colorize's color stays. A plugin's filter has its own **Reset** that puts its options back. **Reset** is one undo step.

Image filters' **Reset** leaves a plugin's filters as they were.

## Reset all sliders

**Reset all sliders** is in the command list ([[Cmd+K]]). It puts every slider back at once: Transforms, Adjustments, Image filters, and a plugin's filters too. It's one undo step. It resets sliders only: the palette, Dither, characters and the canvas size stay as they are.

## When it doesn't seem to work

- Settings are the host's alone in a room, so for an artist **Reset all sliders** and every **Reset** are off.
- Inside an art layer the settings are off: step out first.
- A new drawing starts with every slider at its default, so there's nothing to reset there.
