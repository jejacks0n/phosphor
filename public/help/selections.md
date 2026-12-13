---
title: Selections
group: tools
summary: What a selection acts on, and how to copy, cut, paste and move one.
keywords: selection, copy, cut, paste, move, nudge, float, stamp, flip, rotate, clipboard, deselect, all layers
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#the-select-tool
related: select, wand, moving-between-layers, crop
order: 23
---
A selection is the cells that [Select](help:select) or the [Magic Wand](help:wand) have picked. Holding [[Shift]] adds to it, [[Alt]] takes from it, and both keep only the overlap. The painting tools stay inside it, and Escape or **Deselect** drops it.

## What it acts on

Copy, Cut, Delete, moving, **Stamp**, flipping, rotating and the recolor buttons act on the selected layer alone. Turn on **All layers** and they act on every drawing layer that shows. Shapes are VECTOR's and are left where they are.

## Copy, cut and paste

[[Cmd+C]] and [[Cmd+X]] also put the selection on the system clipboard: as colors and layers into another Phosphor tab, as characters and colors into Moebius, and as plain text, a line per row, anywhere else. [[Cmd+V]] pastes whatever you copied last. A paste lands floating and selected, on the selected layer, at the Edit Mode cursor or else the selection, so you can drag it into place. The paste button pastes only what you copied in this tab.

## Moving

Drag inside the selection, or use the arrow keys, to float it: you can let go, drag again and nudge as often as you like, and what it passes over comes back. It's set down when you deselect, select something else or make any other change. The whole move is one undo step. It can go past the canvas's edge while floating; what's past the edge is gone once it's set down.

**Stamp** leaves a copy where it is and floats on from there. **Flip** buttons turn the selection and its characters (┌ to ┐, ▌ to ▐); **Rotate 90°** is off while the selection has characters on the layers it acts on.

## When it doesn't seem to work

- If Delete seems to do nothing, what you selected is on another layer.
- You can't change a hidden layer.
- **Crop** and **Merge down** use a selection too: see [Crop](help:crop) and [Merge down](help:merge-down).
