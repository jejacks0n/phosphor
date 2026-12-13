---
title: Adding and managing layers
group: layers
summary: Add, duplicate, rename, delete, hide, reorder and clear layers.
keywords: add layer, add vector layer, duplicate, rename, delete, hide, eye, reorder, move up, move down, clear layer, layer menu
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#the-layers-list
related: layers, drawing-layers, vector-layers, merge-down
order: 12
---
The **LAYERS** panel lists the drawing's layers from the top. Its header counts them ("3 of 64 layers") and has **Add layer** and **Add vector layer**, which put a new layer directly above the selected one and select it. [[Shift+Alt+N]] adds a drawing layer and [[Shift+Alt+V]] a vector layer (not while you type in Edit Mode: press [[Escape]] first).

## A row

- The eye hides or shows the layer. Hidden layers leave the screen and the exports; nothing on them is lost. It isn't an undo step.
- Drag a row to reorder. A line shows where it lands: between rows, or directly above the base, never below it.
- Click the selected row's name, double-click any name, or press [[F2]] to **Rename**. [[Enter]] keeps the name, [[Escape]] keeps the old one. Up to 40 characters; blank puts the default back.

## The ⋯ menu

Every row but the base has one: **Rename**, **Duplicate** (a copy directly above, "Layer 2 copy", selected), **Delete**, **Merge down** (see [Merge down](help:merge-down)), **Move up** and **Move down**. The base can't be deleted, duplicated or moved.

Adding, moving, duplicating and deleting are undo steps; renaming and the eye aren't.

## Clear layer

The toolbar's **Clear layer** removes everything drawn on the selected drawing layer, after asking "Clear Layer 1?". It isn't on the toolbar with the base selected, or on VECTOR.

## When it doesn't seem to work

- "A drawing can have up to 64 layers." At 64, adding and **Duplicate** are off.
- **Move up** is off on the top layer, **Move down** on the one directly above the base.
- In a room, **Delete** asks "Delete Layer 1 for everyone?", and a layer someone else is working on can't be deleted. Clear layer is the host's, and not while others draw.
- A change to the stack is off while a room's drawing is paused.
