---
title: Image filters
group: sliders
summary: The section of effects that work on the picture itself, and a plugin's filters after it.
keywords: image filters, effects, blur, simplify, sharpen, edges, plugin filter, aberration, picture
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#the-left-column
related: sliders, blur-slider, flatten, sharpen, edges, edgeThickness, plugins, nothing-changed
order: 20
---
**Image filters** is a section in the settings panel, after **Transforms** and **Adjustments**. Its sliders (**Blur**, **Simplify**, **Sharpen**, **Edges** and **Edge thickness**) work on the picture itself, before it's converted to characters.

## Where it shows

Only with the base layer picked, and only with a real picture. On a blank canvas, or after Flatten, a note says **Image filters require an image**. After **Bake** or **Blend into source image** the picture is a working copy, and the filters work on it as on the one you opened. They don't reach paint, typed cells or shapes.

## A plugin's filters

A plugin can add filters. Each one gets a group of its own after Image filters, with its name and a **Plugin** chip, in the same places Image filters show, and not in a room. Its options are drawn like a plugin solver's, and each change is an undo step.

- A filter runs only while one of its options is off its default, so installing one changes nothing by itself.
- Its group's **Reset** puts the filter's options back. Image filters' **Reset** leaves plugin filters alone; **Reset all sliders** clears them too.
- Filters work on the picture after Blur, Simplify and Edges, one after another in the order their groups show, and then come the color sliders, Sharpen and the palette.
- Folded, a group says how many of its options are on.
- Bake bakes in the filters that are running, and Flatten clears them.

## When it doesn't seem to work

- A filter's group dims and says why: that the filter isn't installed, or is off (the plugin is off in Settings, Plugins), and the picture shows without it. A filter can also fail to build, or lose the graphics card until you reload.
- Settings are off for an artist in a room, and inside an art layer.
