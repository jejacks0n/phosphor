---
title: I moved a slider and nothing changed
group: why
summary: What "No visible change · Why?" means, and the reasons a move can show nothing.
keywords: no visible change, why, slider, nothing happened, covered, hidden, pinned
related: sliders, paint-hidden, edgeThickness, colorizeStrength, threshold, dither
order: 1
star: true
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#the-sliders-and-undo
---
When you move a slider and nothing you can see changes, a small mark appears under it: **No visible change · Why?** Why? opens the slider's article with the reason in a box at the top. The mark goes at your next change, and only the latest change has one.

## The reasons

- **The base's eye is off.** The slider changed the base, but the base is hidden, so nothing shows.
- **A layer above covers those cells.** The picture changed under a layer that hides it. The finding names the layer and how many cells.
- **Characters pinned on the base hold there.** A pinned character stays as it is; the converter doesn't pick there.
- **The slider waits on another.** Edge thickness needs Edges above 0, Colorize's color needs Strength above 0, Threshold's colors need Threshold above 0, and Dither style needs Dither above 0.
- **Every cell picked the same.** The picture changed, but each cell still picked the same character and colors.

## What it doesn't do

The mark only says so when the cells were compared. If it can't tell why, it says nothing.

## When it doesn't seem to work

See [How the sliders work together](help:sliders) for which sliders apply to which layers.
