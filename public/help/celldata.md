---
title: Cell data
group: tools
summary: Adds and edits records that a plugin keeps on grid cells.
keywords: cell data, records, plugin, kind, paint, erase, select
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/plugins.md#the-cell-data-tool
related: plugins, plugin-parts
order: 17
---
The {{celldata}} **Cell data** tool appears in the [ANSI](help:renderStyle) toolbar after the [Eyedropper](help:picker). It shows only when an active [plugin](help:plugins) defines a record kind ([Where a plugin's parts appear](help:plugin-parts)). These records stay with the drawing, apart from the art.

## Modes

- **Paint** puts the row's values on every cell you drag over. Click a record to open its edit box instead.
- **Erase** removes records from every cell you drag over.
- **Select** drags a box over cells. Drag inside the box to move records by whole cells. Press **Delete** or **Backspace** to clear them.

Records go on the layer selected in [LAYERS](help:layers), the base included, and the tool works on that layer's alone. Other shown layers' records show faint, and other hidden layers' don't show. A plugin can refuse its records on some layers, often by a setting in the layer's {{more}} menu: **Paint** puts nothing there and a message gives the plugin's reason. A setting change that makes a layer refuse them removes the ones it has, in the same undo step.

Each drag that sets, clears, or moves records is one [undo](help:undo) step.

## When it doesn't seem to work

The tool stays hidden until an active plugin defines a record kind. If **Paint** puts nothing and a message appears, the selected layer doesn't take that kind: pick another layer, or change the plugin's setting on it. Typing and moving a selection leave cell data in place, though [Crop](help:crop) moves it. Records belong to a layer: duplicating it copies them, deleting it removes them, and merging it brings them into the layer under it.
