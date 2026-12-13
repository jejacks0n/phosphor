---
title: Flatten
group: layers
summary: Turns everything the drawing shows into plain cells and removes the image.
keywords: flatten, flatten layers, cells, remove image, edit artwork, draw on top, hidden layers
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#flattening
related: merging, bake, base-layer, nothing-changed
order: 10
---
**Flatten** (beside Bake in the toolbar, or in **Actions** on a narrow screen) is for when the picture looks the way you want and you're ready to work on it as cells. Every cell becomes plain, exactly the character and colors it shows now, and the image is removed. Nothing on the canvas changes, and nothing converts anymore: the color you pick is the color you see.

(The **Simplify** slider's id is `flatten`; it's a different thing, in [Simplify](help:flatten).)

## Where the cells go

It asks, as opening an ANSI file does:

- **Edit artwork** (the default): the cells go on one drawing layer, over a black base.
- **Draw on top**: the cells are the base layer, every character pinned, and what you draw goes on top.

## Afterward

- Every other layer goes, its content now in those cells. A hidden layer goes too, with what's on it; the dialog says so first.
- The sliders are back at neutral and the **Image filters** section no longer shows, since there's no image. Transforms and Adjustments still tint what you draw.
- The palette stays as the colors it had.
- Undo brings the image, the sliders and your layers back.

## When it doesn't seem to work

- Off in an animation: Flatten "replaces the underlying image across all frames, so it is only available for single-frame artwork."
- In a room, only the host flattens, and with others there it warns that flattening can't be undone.
- Inside an art layer: exit it first.
