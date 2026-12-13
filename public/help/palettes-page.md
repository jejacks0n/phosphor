---
title: The Palettes page
group: colors
summary: Browse palettes, use one for your drawing, save favorites, and search Lospec.
keywords: palettes, lospec, library, favorites, use this palette, put back, hex, search lospec
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#the-color-layer
related: palettes, custom-colors, quantize, color-picker
order: 6
---
The **Palettes** tab of the color layer shows a palette list on the left and details on the right. Click **Manage** beside [Color palette](help:quantize) to open it. On a small window it opens as a dialog, and on a [phone](help:phone) it fills the screen. Use **Up** and **Down** arrows to move through the list.

## Browsing palettes

**This drawing** sits first (or **New drawings** on the [start screen](help:start-screen)). Below it sit **Favorites** (starred or fetched from Lospec, saved in this browser) and **Library** (Lospec palettes built into Phosphor). Type in **Filter palettes…** to filter by name or author, and click **Favorites** or **Library** to fold them.

## Using a palette

The right pane shows the palette's name, author, colors, **Use this palette**, **Favorite**, **Save .hex**, and **On Lospec**. Clicking **Use this palette** switches Color palette to **Custom color list** with those colors. A banner reads "This drawing's colors were replaced" with a **Put back** button to restore what you had before. Closing the layer keeps the palette in use.

With a Custom color list, **This drawing** becomes the editor ([Custom colors](help:custom-colors)). With another palette, it shows read-only swatches and **Edit as a Custom color list**.

## Search Lospec

Under **Not here? Search Lospec.** type a palette name (`Sweetie 16`), id (`sweetie-16`), or lospec.com link, then click {{search}}. Phosphor asks lospec.com for that single palette only when you click, and saves it in **Favorites**. Palettes over 256 colors keep their first 256 and say so.

## When it doesn't seem to work

- If Lospec has no matching palette or can't be reached, a message says so and nothing saves (both give the same message in a browser).
- **Use this palette**, **Put back**, and the editor turn off when settings lock in a [shared room](help:drawing-together).
- **Edit as a Custom color list** turns off for [Limited count](help:colorCount) when there's no picture.
