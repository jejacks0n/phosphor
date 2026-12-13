---
title: How the sliders work together
group: sliders
summary: The order the sliders run in, and which ones wait on another.
keywords: sliders, order, pipeline, transforms, adjustments, filters, undo, reset
related: nothing-changed, colorizeStrength, levelsBlack, threshold, blur-slider, edges, dither
order: 0
star: true
video: walkthrough@5:32
chapter: Color transforms and adjustments
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#the-sliders-and-undo
---
The sliders in the settings panel change the picture before it's converted to characters. They come in three sections, **Transforms**, **Adjustments** and **Image filters**, and they all work on the picture itself, together.

## The order they run in

- **Transforms**: [Colorize](help:colorizeStrength), [Hue shift](help:hue) and then [Invert](help:invert).
- **Levels** (Black point, White point and Midtones) run before the other adjustments.
- The other **Adjustments** follow, with [Posterize](help:posterize) and [Threshold](help:threshold) after them, Threshold last.
- The **color palette** is applied after those, and the characters are picked from the result.

The Image filters ([Blur](help:blur-slider), [Simplify](help:flatten), [Sharpen](help:sharpen), [Edges](help:edges) and [Edge thickness](help:edgeThickness)) work on the picture too. They apply to the base layer only, and only where there's a picture.

## The adjustments

[Brightness](help:brightness), [Contrast](help:contrast), [Black point](help:levelsBlack), [White point](help:levelsWhite), [Midtones](help:levelsMid) and [Saturation](help:saturation) change tones and color. Moving one changes your edits on drawing layers along with the picture, and with Threshold on, your paint splits into its two colors as the picture does.

## Some sliders wait on another

- [Edge thickness](help:edgeThickness) does nothing while **Edges** is 0.
- Colorize's color does nothing while [Colorize](help:colorizeStrength) is 0.
- Threshold's **Dark color** and **Light color** do nothing while [Threshold](help:threshold) is 0.
- [Dither style](help:ditherStyle) does nothing while [Dither](help:dither) is 0.

## Undo

Moving a slider is an undo step, like a brush stroke. A whole drag is one step, a run of arrow-key nudges is one, and so is **Reset**. **Reset all sliders** in the command list puts every slider back at once.

## When it doesn't seem to work

See [I moved a slider and nothing changed](help:nothing-changed).
