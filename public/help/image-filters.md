---
title: Image filters
group: sliders
summary: Effects that work on the picture itself, plus plugin filters after them.
keywords: image filters, effects, blur, simplify, sharpen, edges, plugin filter, aberration, picture
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#the-left-column
related: sliders, blur-slider, flatten, sharpen, edges, edgeThickness, plugins, nothing-changed
order: 20
---
**Image filters** sits below **Transforms** and **Adjustments**. Its sliders ([Blur](help:blur-slider), [Simplify](help:flatten), [Sharpen](help:sharpen), [Edges](help:edges), and [Edge thickness](help:edgeThickness)) adjust your photo before cells form.

## Where it shows

Image filters shows only when the [base layer](help:base-layer) is active and holds a photo. On a blank sheet or after [Flatten](help:flatten-layers), a note says **Image filters require an image**. To get them on a drawing, merge a layer down with [Blend into source image](help:into-the-image): it draws the layer into the picture, and the filters work on it. {{bake}} [Bake](help:bake) keeps a photo's filters working, but a blank sheet stays blank after a Bake, so the note stays. They never touch paint, typed text, or shapes.

## Plugin filters

A [plugin](help:plugins) can add custom filters ([Where a plugin's parts appear](help:plugin-parts)). Each gets a box below Image filters with a **Plugin** chip, except in a [shared room](help:drawing-together). Each drag makes one [undo](help:undo) step.

A plugin filter runs only when you move a control off default. Installing one won't change art on its own. Closed, its bar shows how many controls are active. Its **Reset** clears that box alone, while Image filters' **Reset** skips plugins. **Reset all sliders** clears both ([Resetting sliders](help:reset-sliders)).

Plugin filters run after Blur, Simplify, and Edges from top to bottom. Color sliders, Sharpen, and your [palette](help:quantize) run last. Bake locks active filters in, and Flatten clears them.

## When it doesn't seem to work

A filter dims and says why if its plugin is off or missing in [Settings](help:settings), **Plugins**, or if the GPU needs a page reload. Controls also lock for guests in a shared room and inside an [art layer](help:art-layers).
