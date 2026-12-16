---
title: Snap to
group: vector
summary: Put the points you place or drag on the cell grid, so shapes turn into clean characters.
keywords: snap, snap to, cells, half cells, grid, magnet, clean edges, none
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/vector.md#snap-to
related: vector, pen, vshape, vnode, vselect
order: 10
---
Click **Snap to** in [VECTOR](help:vector)'s tool row (shown as {{snap}} on a narrow screen, lit while snapping). It locks points you place or drag to the grid so shape edges line up with clean glyphs.

## The choices

**None** (the default) leaves points right under the pointer. **Cells** locks points onto cell corners. **Half cells** locks to cell halves both ways (corners, edge centers, and cell centers), right where [half blocks](help:draw-with) split a cell (`▀`, `▄`, `▌`, `▐`).

## What snaps

[Pen](help:pen) points and [Shape](help:vshape) corners snap as you draw, while Pen curve handles stay free. Dragged points in [Node](help:vnode) snap too, while curve handles and [gradient](help:fill-stroke) handles stay free.

With [Vector select](help:vselect), moving snaps the box corner nearest your grip, and scaling snaps the handle you drag. Rotating doesn't snap. Hold [[Shift]] to keep straight angles first, then snap along that line. Hold [[Cmd]] ([[Ctrl]] on Windows and Linux) while dragging to skip snapping.

## When it doesn't seem to work

Your snap pick resets to **None** when you reload. Turning it on leaves old shapes alone; only points placed or moved afterward snap.
