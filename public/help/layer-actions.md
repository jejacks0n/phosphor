---
title: Adding and managing layers
group: layers
summary: Add, duplicate, rename, delete, hide, reorder, and clear layers.
keywords: add layer, add vector layer, duplicate, rename, delete, hide, eye, reorder, move up, move down, clear layer, layer menu, layer settings, plugin settings
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#the-layers-list
related: layers, drawing-layers, vector-layers, merge-down
order: 12
---
The **LAYERS** panel lists your [layers](help:layers) from top to bottom. Its header shows the count ("3 of 64 layers") next to {{add-cells}} **Add layer** and {{add-vector}} **Add vector layer**. Adding puts the new layer right above the selected layer and picks it. Press [[Shift+Alt+N]] for a drawing layer or [[Shift+Alt+V]] for a vector layer (outside [Edit Mode](help:text); press [[Escape]] first).

## Visibility, order, and names

Click {{eye}} on a row to hide or show a layer. Hidden layers drop out of the screen and exports while keeping their art, and toggling visibility isn't an [undo](help:undo) step. Drag a row to move it in the stack; a line marks where it lands, always above the [base](help:base-layer).

Click a picked row's name, double-click any name, or press [[F2]] to **Rename**. Press [[Enter]] to save or [[Escape]] to cancel. Names hold up to 40 characters, and clearing the name brings back the default.

## The row menu and Clear layer

Every row except the base has a {{more}} menu with **Rename**, **Duplicate** (adds "Layer 2 copy" above and selects it), **Delete**, [Merge down](help:merge-down), **Move up**, and **Move down**. Adding, moving, duplicating, and deleting are undo steps, while renaming isn't.

A [plugin](help:plugins) can keep settings on a layer. Each one that takes the picked layer has its own section in the settings column, right after **Layer**, titled with the setting's name and the layer's, with the plugin's name beside them; each change there is an undo step. It's also at the end of the layer's {{more}} menu ("Resize…"), which picks the layer and opens its section. The base gets a {{more}} menu only for these.

Click {{clear}} **Clear layer** in the toolbar to wipe everything drawn on the picked drawing layer after confirming "Clear Layer 1?". It hides when the base is picked or on [VECTOR](help:vector).

## When it doesn't seem to work

- "A drawing can have up to 64 layers." At 64, adding and **Duplicate** turn off.
- **Move up** is off on the top layer, and **Move down** is off right above the base.
- In a [shared room](help:drawing-together), **Delete** asks "Delete Layer 1 for everyone?", and layers another artist is editing can't be deleted. Clear layer belongs to the host and turns off while others draw.
- Stack changes turn off while a room's drawing is paused.
- A plugin's setting is missing from a layer's {{more}} menu and the settings column when the plugin says it isn't for that layer, when the plugin is off, or in a shared room, where plugins don't run.
