---
title: Bake
group: layers
summary: Makes the picture as it looks now your image, and puts the sliders back to neutral.
keywords: bake, flame, sliders, reset sliders, keep full color, snap to CGA colors, snap to VGA colors, press shapes
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#baking
related: merging, flatten-layers, base-layer, sliders
order: 9
---
**Bake** (the flame button in the toolbar, or **Actions** on a narrow screen) makes the picture as it looks now your image, and puts the Transforms, Adjustments and Image filters sliders back to neutral, so you can start another round on top of the result. Nothing on the canvas changes.

## What it does

- The color sliders tint your paint, your layers' cells and your edits to the base, so baking burns them in. Your color pair and anything you've copied too.
- The palette isn't baked: it keeps applying.
- Shapes on a vector layer directly on the base are pressed into the base's pixels and stop being shapes. Shapes higher in the stack stay shapes.
- With the CGA or VGA palette it asks how to keep the colors: **Keep full color** or **Snap to CGA colors** (**Snap to VGA colors**). Snapping keeps only the palette's colors, so full color later won't bring the in-between shades back.
- Undo brings the original image and the sliders back. Once you've baked, saving keeps only the baked image.

## When it doesn't seem to work

- "Nothing to bake: all sliders are at default values and there are no shapes on the image."
- It's refused while the base is hidden, or a vector layer with shapes directly on it.
- In a room, only the host bakes. With others there, it asks first and warns that baking can't be undone.
- Inside an art layer: exit it first.

Unlike [Flatten](help:flatten-layers), Bake keeps an image for the sliders to keep working on.
