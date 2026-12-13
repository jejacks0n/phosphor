---
title: Merge down, Bake and Flatten
group: layers
summary: Three ways to put layers and picture together without changing how the art looks.
keywords: merge down, bake, flatten, blend into source image, keep crisp cells, make art layer, clear layer
video: walkthrough@7:51
chapter: Merging, blended
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#merge-down
related: layers, base-layer, layer-chars
order: 5
---
None of these changes how the canvas looks. Undo brings back what they took.

## Merge down

**Merge down** puts the selected layer into the layer under it, and the merged layer leaves the stack. It's in the toolbar, a row's **⋯** menu and the Select tool's row. The Select tool's row merges only what's inside the selection, while there is one.

## Bake

**Bake** makes the picture as it looks now your image, and puts the Transforms, Adjustments and Image filters sliders back to neutral. The palette isn't baked.

## Flatten

**Flatten** turns everything the drawing shows into plain cells and removes the image. It asks where the cells go: **Edit artwork** or **Draw on top**. Hidden layers are removed with what's on them.

## When it doesn't seem to work

- Merge down is off on the base, for a drawing layer onto a vector layer, and in an animation with more than one frame.
- All three are refused while a layer they read is hidden.
- Bake is off with the sliders at their defaults and no shapes to press in. Flatten is off in an animation.
- In a room, only the host merges, bakes or flattens, and they can't be undone there.
