---
title: Flatten
group: layers
summary: Turns the whole drawing into plain cells and removes the image.
keywords: flatten, flatten layers, cells, remove image, edit artwork, draw on top, hidden layers
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#flattening
related: merging, bake, base-layer, nothing-changed
order: 10
---
Click {{flatten}} **Flatten** beside {{bake}} [Bake](help:bake) in the toolbar, or under **Actions** on a narrow screen. Use it when your art looks finished and you want plain cells to edit by hand. Every cell turns into exact colors and glyphs, and the [base photo](help:base-layer) goes away. What you see stays the same, and picked colors match the screen.

The [Simplify](help:flatten) slider uses the id `flatten`, though it runs on the photo before cells form.

## Where the cells go

Like [opening](help:opening) an ANSI file, Flatten asks where to put cells. **Edit artwork** (the default) puts them on one [drawing layer](help:drawing-layers) over black. **Draw on top** puts them on the base layer with every glyph pinned so edits paint above them.

## After flattening

All other layers merge into those cells. [Hidden layers](help:layer-actions) merge in too, and a prompt warns you first. Sliders reset, and [Image filters](help:image-filters) hide with no image left. [Transforms and Adjustments](help:sliders) still tint your art, and the [palette](help:quantize) keeps its colors. [Undo](help:undo) brings back your photo, sliders, and layers.

## When it doesn't seem to work

- Flatten locks during [animation](help:animation). It "replaces the underlying image across all frames, so it is only available for single-frame artwork."
- In a [shared room](help:drawing-together), only the host can flatten, and Phosphor warns that you can't undo it.
- Flatten locks inside an [art layer](help:art-layers), so exit first.
