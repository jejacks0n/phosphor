---
title: The ghost
group: animation
summary: Nearby frames shown dimmed as a guide that never plays or exports.
keywords: ghost, onion skin, opacity, frames before, frames after, dim, guide
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/animation.md#the-ghost
related: animation, frame-kinds, carrying-cells
order: 6
---
The ghost shows nearby frames dimmed behind your current frame so you can draw by them. It's only a guide, so it never plays or exports. Click {{ghost}} **Ghost** on the [animation bar](help:animation-bar) to adjust its settings.

## Settings

**Show ghost** starts on; turn it off to hide other frames. **Ghost opacity** sets brightness from 0% (hidden) to 100% (solid), starting at 35% and saved in this browser.

**Frames before** shows 1 to 5 earlier frames (starting at 1). **Frames after** shows 0 to 5 upcoming frames (starting at 0) in a cool blue tint so future poses stay distinct. Both save in this browser, and frames further away look fainter.

## Where it shows

The ghost appears on **Blank** frames ([The three kinds of frame](help:frame-kinds)) in the [ANSI](help:renderStyle) view and [Preview](help:preview) wherever the current frame is empty. Wipe frames have no ghost, and the ghost stops at an earlier Wipe. On [VECTOR](help:vector), carried shapes on Blank frames show as dimmed outlines even when Ghost is off.

## Carried cells aren't a ghost

Blank frames inherit earlier cells as real cells that play and [export](help:export) solid. The ghost shows upcoming frames and cells drawn with **Keep on this frame only** ([Carrying and owning a cell](help:carrying-cells)).
