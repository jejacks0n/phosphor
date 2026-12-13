---
title: Clips and masks
group: vector
summary: A shape that shows the rest of its group only inside itself.
keywords: clip, mask, make clip, release clip, clipping, group, svg
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/vector.md#clips
related: vector, vector-groups, svg-import, shape-actions
order: 6
---
A clip is a shape in a [group](help:vector-groups) that hides the rest of the group outside its outline, like stripes inside a star. Put the clip shape on top, then select it with what it should clip. Click {{clip}} **Make clip** (after {{ungroup}} **Ungroup**) or pick it from the [right-click menu](help:vector-menu).

This makes a group named **Clip 1**, **Clip 2**, and so on. **Make clip** has no key, and plain **Group** doesn't make a clip.

## What you see

The clip itself draws nothing. Everything else in the group shows only inside its shape. Open paths count as closed. This applies on screen, in cells, and in [Bake](help:bake), [Flatten](help:flatten-layers), and [exports](help:export).

From outside, clicks hit only what shows of the group, not the hidden clip. Double-click to step inside and click the clip's dotted outline to move, scale, or reshape it. An [art layer](help:art-layers) under a clip shows whole cells without slicing glyphs. Moving the clip brings hidden cells back.

## Releasing and masks

Click {{clip}} **Release clip** to make the clip a normal shape again with its fill and outline. The group stays. The button reads **Release clip** when you pick a clip or clipped group. An SVG mask that only shows or hides imports as a clip ([Importing SVG](help:svg-import)), while fading masks don't.

## When it doesn't seem to work

**Make clip** needs two or more items on the same layer and level. The top item must be a shape, not a group, art layer, or [guide](help:follow-path). A clip stays tied to its group, so **Group**, **Make clip**, **Join**, **Add**, **Subtract**, and **Guide** skip it.
