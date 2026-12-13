---
title: iCE colors
group: colors
summary: Whether bright backgrounds are bright or blink.
keywords: ice, ice colors, blink, bright backgrounds, sauce
related: quantize, palettes, sauce, status-bar
order: 3
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/characters.md#ice-colors
---
On DOS a background's fourth bit was blink. Art made with iCE colors used it for bright backgrounds instead. The **iCE colors** checkbox on the SAUCE tab (and the **iCE** button in the ANSI view's status bar) says which you mean. On, bright backgrounds are bright. Off, they blink, as on DOS. A new drawing starts with it on.

## What blinks

Only a character of your own (typed, opened, pasted or pinned) on a bright background. Paint and the picture never blink. Only the ANSI view blinks; the Preview and image exports show the cell steady.

## When it doesn't seem to work

- It's for a drawing in 16 colors (CGA, or a Custom list of exactly 16). In any other palette the checkbox is off, saying "Only for 16-color drawings".
- A system that asks for reduced motion shows the cell steady.
- Changing it is one undo step.
