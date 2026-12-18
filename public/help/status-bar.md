---
title: The status bar
group: start
summary: The readout under the art: layer, cell under the cursor, zoom, and display switches.
keywords: status bar, layer name, colors, zoom, reset zoom, overwrite, dom, canvas, 8px, 9px, letter spacing, ice, smooth, hex, col row
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#other-tools
related: zoom, sauce, ice-colors, typing-modes, picker, select
order: 6
---
The bar under the [ANSI](help:renderStyle) and [VECTOR](help:vector) views starts with the active [layer's](help:layers) name. That way, a folded panel or a [phone](help:phone) still shows where you're drawing.

## What the bar shows

- [Edit Mode](help:text) shows the cursor's column and row, plus its character, **FG**, and **BG**. It also shows if each comes from the edit layer or the [base](help:base-layer).
- [Select](help:select) shows the selection's size and place.
- The [Eyedropper](help:picker) shows its last picked colors and where each came from.
- On the right, hints show what held keys do with your tool. [[Space]] [pans](help:hand), while [[Shift]] or [[Alt]] change selections, picks, and lines.

When the bar is narrow, hex codes hide first. Hover a swatch to see its code. Narrower still, groups wrap onto another line.

## Display switches

- A zoom percentage shows away from 100%; click it to reset [Zoom](help:zoom).
- **Overwrite**, **Insert**, or **Partial** shows in Edit Mode; click it to switch [typing modes](help:typing-modes).
- **Canvas** or **DOM** switches how the ANSI view draws. The label shows the mode you'd switch to; DOM is experimental.
- **8px** or **9px** is the drawing's [Letter spacing](help:sauce): click it to switch. At 9px every cell is 9 pixels wide, as a VGA draws them and as 16colo.rs shows the file. It's one undo step, and in a [shared room](help:drawing-together) only the host can change it. A font drawn narrower than 8 has no button.
- **iCE** turns on bright backgrounds ([iCE colors](help:ice-colors)) in 16-color drawings. In a [shared room](help:drawing-together), only the host can change it.
- **Smooth** toggles anti-aliased text. Turning it off gives crisp pixel edges.
