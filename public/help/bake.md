---
title: Bake
group: layers
summary: Locks your slider changes into the base image and resets the sliders.
keywords: bake, flame, sliders, reset sliders, keep full color, snap to CGA colors, snap to VGA colors, press shapes
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#baking
related: merging, flatten-layers, base-layer, sliders
order: 9
video: https://vimeo.com/1256011297
poster: bake.jpg
---
Click {{bake}} **Bake** in the toolbar, or under **Actions** on a narrow screen. It turns the current picture into your new [base image](help:base-layer). Then it resets the [Transforms](help:sliders), [Adjustments](help:sliders), and [Image filters](help:image-filters) sliders. The canvas looks the same, and you can start a fresh round of changes. Unlike {{flatten}} [Flatten](help:flatten-layers), Bake keeps a base image so your sliders and filters still work.

## Colors and palettes

Color sliders also tint your paint, [drawing layers](help:drawing-layers), and edits on the base. Bake locks those colors in, along with your [color pair](help:color-pair) and anything you [copied](help:selections).

Your [color palette](help:quantize) doesn't reset. It keeps applying to the baked image. With the CGA or VGA palette, Phosphor asks whether to **Keep full color** or **Snap to CGA colors** (or **Snap to VGA colors**). Snapping keeps only those palette colors in the image. Switching to full color later won't bring back the shades in between.

## Shapes and undo

Shapes on a [vector layer](help:vector-layers) right above the base are pressed into the base pixels. They stop being shapes, while shapes on higher layers stay shapes.

[Undo](help:undo) brings back your original image and slider settings. Once you bake, [saving](help:saving) keeps only the baked image.

## When it doesn't seem to work

- "Nothing to bake: all sliders are at default values and there are no shapes on the image." Here, "shapes on the image" means shapes on a vector layer right above the base.
- The base layer must be visible. If a vector layer right above the base has shapes, it must be visible too.
- In a [shared room](help:drawing-together), only the host can bake. When others are there, Phosphor asks first and warns that you can't undo it.
- Bake is off while you're inside an [art layer](help:art-layers). Exit the art layer first.
