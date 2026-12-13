---
title: Sliders overview
group: sliders
summary: The order the sliders run in, and which ones wait on another.
keywords: sliders, order, pipeline, transforms, adjustments, filters, undo, reset
related: nothing-changed, colorizeStrength, levelsBlack, threshold, blur-slider, edges, dither
order: 0
video: walkthrough@5:32
chapter: Color transforms and adjustments
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#the-sliders-and-undo
---
The sliders in the settings panel change your picture before it turns into cells. They sit in three groups: **Transforms**, **Adjustments**, and [Image filters](help:image-filters).

## The order they run in

**Transforms** run first: [Colorize](help:colorizeStrength), [Hue shift](help:hue), and [Invert](help:invert). Next come **Levels** ([Black point](help:levelsBlack), [White point](help:levelsWhite), and [Midtones](help:levelsMid)).

The rest of **Adjustments** follow, with [Posterize](help:posterize) next and [Threshold](help:threshold) last. Then your [color palette](help:quantize) runs, and Phosphor picks the cells.

[Image filters](help:image-filters) ([Blur](help:blur-slider), [Simplify](help:flatten), [Sharpen](help:sharpen), [Edges](help:edges), and [Edge thickness](help:edgeThickness)) act on the [base layer](help:base-layer) alone. They need a picture to run.

## What adjustments affect

[Brightness](help:brightness), [Contrast](help:contrast), Levels, and [Saturation](help:saturation) change tones and colors across the whole drawing. Moving them changes your [drawing layers](help:drawing-layers) too. With Threshold on, your paint splits into its two colors just like the picture.

## Some sliders wait on another

- [Edge thickness](help:edgeThickness) does nothing while **Edges** is at 0.
- Colorize's color does nothing while [Colorize](help:colorizeStrength) is at 0.
- Threshold's **Dark color** and **Light color** do nothing while [Threshold](help:threshold) is at 0.
- [Dither style](help:ditherStyle) does nothing while [Dither](help:dither) is at 0.

## Undo and Reset

Moving a slider is one [undo](help:undo) step, like a brush stroke. A full drag, a run of arrow nudges, or **Reset** each count as one step. Use **Reset all sliders** in the [command list](help:command-list) to reset every slider at once ([Resetting sliders](help:reset-sliders)).

If you moved a slider and saw no change, check [I moved a slider and nothing changed](help:nothing-changed).
