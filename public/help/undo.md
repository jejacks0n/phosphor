---
title: Undo and redo
group: start
summary: Step backward or forward through your recent edits.
keywords: undo, redo, history, step back, cmd+z, ctrl+z, limit, room
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#the-sliders-and-undo
related: versions, sliders, selections, drawing-together, saving
order: 5
---
Click {{undo}} **Undo** or {{redo}} **Redo** in the toolbar, or under **Actions** on a narrow screen. You can also press [[Cmd+Z]] and [[Shift+Cmd+Z]] ([[Ctrl+Z]] and [[Shift+Ctrl+Z]] on Windows and Linux). Both commands are in the [command list](help:command-list), too.

## What counts as one step

A brush stroke, fill, shape edit, or [slider](help:sliders) drag is one step. Typing in [Edit Mode](help:text) groups keystrokes into one step until you pause or make another edit. Moving a [selection](help:selections) becomes one step when you set it down, and undoing floats it again.

While drawing with the [Pen](help:pen), Undo removes only the last point you placed. Adding, moving, duplicating, or deleting a [layer](help:layers) is one step when working alone. Renaming or hiding a layer isn't.

## Limits

Phosphor keeps up to 50 steps in memory (up to 256 MB). Any new edit after Undo clears your Redo steps. Undo history isn't saved in files. Use [Versions](help:versions) to save checkpoints you can come back to. Changing the [color palette](help:quantize) isn't an undo step either. Undo takes back the edit you made before it.

## When it doesn't seem to work

- Inside an [art layer](help:art-layers), Undo only steps back to when you entered it.
- In a [shared room](help:drawing-together), Undo takes back only your own edits. Anything another artist drew on top stays there.
- You can't undo changes to an art layer or [group](help:vector-groups) while another artist is inside it.
- Layer list changes, [Bake](help:bake), [Merge down](help:merge-down), and [Flatten](help:flatten-layers) can't be undone while others draw with you.
