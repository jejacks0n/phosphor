---
title: Cell data
group: tools
summary: Puts and edits the records a plugin keeps on grid cells.
keywords: cell data, records, plugin, kind, paint, erase, select
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/plugins.md#the-cell-data-tool
related: plugins
order: 17
---
The **Cell data** tool shows in the ANSI view's toolbar, after the Eyedropper, only while a plugin that's on declares a kind of record. The records belong to the drawing, not the art.

## Modes

- **Paint** puts the row's values on every cell a drag crosses. A click on a record opens its box instead.
- **Erase** takes the records away from every cell a drag crosses.
- **Select** drags a region over the cells; a drag inside it moves its records by whole cells, and **Delete** or **Backspace** clears them.

Each drag that sets, erases or moves records is one undo step.

## When it doesn't seem to work

- There's no tool until a plugin that's on declares a kind.
- Typing, moving a selection and merging never move the records; a crop does.
