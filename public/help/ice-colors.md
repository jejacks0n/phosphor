---
title: iCE colors
group: colors
summary: Whether bright backgrounds appear bright or blink.
keywords: ice, ice colors, blink, bright backgrounds, sauce
related: quantize, palettes, sauce, status-bar
order: 3
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/characters.md#ice-colors
---
On DOS, a cell's fourth background bit made text blink. Art made with iCE colors uses that bit for bright backgrounds instead. The **iCE colors** box on the [SAUCE](help:sauce) tab and the **iCE** button in the [status bar](help:status-bar) set which one your drawing uses. New drawings start with it on.

When iCE colors is on, bright backgrounds look bright. When it's off, bright backgrounds blink like on DOS.

## What blinks

Only your own characters (typed, opened, pasted, or pinned) blink on a bright background. Paint and the base picture never blink. Blinking shows only in the [ANSI](help:renderStyle) view; the [Preview](help:preview) and image [exports](help:export) keep cells steady.

## When it doesn't seem to work

- iCE colors works only on 16-color drawings (CGA, or a [Custom color list](help:custom-colors) of 16 colors). On any other [palette](help:quantize), the box stays off and says "Only for 16-color drawings".
- If your system asks for reduced motion, cells stay steady instead of blinking.
- Changing iCE colors is one [undo](help:undo) step.
