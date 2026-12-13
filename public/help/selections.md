---
title: Selections
group: tools
summary: What a selection acts on, and how to copy, cut, paste, and move one.
keywords: selection, copy, cut, paste, move, nudge, float, stamp, flip, rotate, clipboard, deselect, all layers
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#the-select-tool
related: select, wand, moving-between-layers, crop
order: 23
---
A selection is the cells picked by [Select](help:select) or the [Magic Wand](help:wand). Hold [[Shift]] to add cells, [[Alt]] to take away, or both to keep the overlap. Paint tools stay inside it, and [[Escape]] or **Deselect** drops it.

## What it acts on

{{copy}} Copy, {{cut}} Cut, {{trash}} **Delete**, moving, and {{stamp}} **Stamp** act on the selected [layer](help:layers) alone. So do flipping, rotating, **Set FG**, and **Set BG**. Turn on **All layers** to act on every visible drawing layer. Shapes stay on [VECTOR](help:vector). [Crop](help:crop) and [Merge down](help:merge-down) also work with selections.

## Copy, cut, and paste

[[Cmd+C]] and [[Cmd+X]] copy to your system clipboard too. They paste as colors and layers in another Phosphor tab, as characters and colors in Moebius, and as plain text elsewhere.

[[Cmd+V]] pastes what you copied last. It lands floating and selected on the active layer, at the [Edit Mode](help:text) cursor or selection corner, ready to drag. The {{paste}} **Paste** button pastes only what you copied in this tab.

## Moving, stamping, and turning

Drag inside a selection, or press arrow keys, to float it. You can drag and nudge as often as you want, and cells under it come back as it moves. It sets down when you deselect, pick something else, or make another edit, counting as one [undo](help:undo) step. Anything left past the canvas edge gets cut off when set down.

Click {{stamp}} **Stamp** to drop a copy and keep floating. Use {{flip-h}} **Flip horizontal** and {{flip-v}} **Flip vertical** to turn cells and characters (`┌` to `┐`, `▌` to `▐`). {{rotate}} **Rotate 90°** turns off when selected layers hold characters.

## When it doesn't seem to work

If **Delete** seems to do nothing, the art sits on another layer. Pick that layer or turn on **All layers**. You also can't edit a [hidden layer](help:layer-actions).
