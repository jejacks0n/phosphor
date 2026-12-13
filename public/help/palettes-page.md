---
title: The Palettes page
group: colors
summary: Browse palettes, use one as the drawing's colors, keep favorites and get one from Lospec.
keywords: palettes, lospec, library, favorites, use this palette, put back, hex, search lospec
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#the-color-layer
related: palettes, custom-colors, quantize, color-picker
order: 6
---
The **Palettes** tab of the color layer is a list on the left and the chosen row's details on the right. **Manage** beside the Color palette opens it. On a small window it opens as a dialog, and on a phone it takes the whole window. The up and down arrow keys walk the list.

## The list

- **This drawing** comes first (**New drawings** on the start screen, the palette the next drawing starts with).
- **Favorites** holds palettes you starred or got from Lospec, kept in this browser.
- **Library** holds palettes from Lospec that come with Phosphor.
- **Filter palettes…** narrows the rows by name or author. **Favorites** and **Library** fold on their titles.

## A palette's details

Its name, author and colors, with **Use this palette**, **Favorite**, **Save .hex** and **On Lospec** (its page). **Use this palette** sets the Color palette to **Custom color list** with those colors. A line then says "This drawing's colors were replaced" with **Put back**, which restores the palette and list from before the first Use. Closing the layer keeps what's in use.

## Search Lospec

Under **Not here? Search Lospec.** type a palette's name (`Sweetie 16`), its id (`sweetie-16`) or a lospec.com link, then press the search button. Phosphor asks lospec.com for that one palette, only when you press it, and keeps it in **Favorites**. One with more than 256 colors keeps its first 256, and says so.

## This drawing

With a Custom color list, **This drawing** is the list's editor: see [Custom colors](help:custom-colors). With another palette it shows the colors read-only, and **Edit as a Custom color list** makes them the list.

## When it doesn't seem to work

- The search says Lospec has no palette by that name, or it couldn't be reached; nothing is kept then. In a browser, those two give the same message.
- **Use this palette**, **Put back** and the editor are off while the settings are locked in a room.
- **Edit as a Custom color list** is off for Limited count with no picture.
