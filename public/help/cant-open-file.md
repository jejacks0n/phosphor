---
title: A file Phosphor can't open
group: why
summary: A file Phosphor can't read may be opened by a plugin, which it offers to turn on, update or install.
keywords: open, can't open, cannot open, unsupported, file, format, plugin offer, turn on and open, install and open, msg, synchronet
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/plugins.md#when-someone-opens-your-file-first
related: opening, plugins, marketplace, plugin-turned-off, plugins-off
order: 2
---
Phosphor opens images, [.pho projects](help:pho-files), SVGs, and art files (`.ans`, `.utf8ans`, `.asc`, `.txt`, `.nfo`, `.diz`, `.xb`, `.bin`). For any other file, it checks if a [plugin](help:plugins) opens that kind and asks you first.

## What Phosphor asks

No plugin code runs until you say yes. It checks matches in this order: **Turn on and open** if an installed plugin is off, **Update and open** if the [Marketplace](help:marketplace) has a newer build, or **Install and open** from the Marketplace.

**Official** plugins come first, and non-official ones show a clear note. If several fit, you can pick one. The box shows the name, source, and whether it runs code. Say yes and the file opens right up. **Not now** and [[Esc]] close it cleanly.

## When it doesn't seem to work

- "Phosphor cannot open" with the file list means no Marketplace plugin handles that ending.
- "The Marketplace couldn't be reached" means Phosphor couldn't reach the web. Try again later.
- If the plugin stopped because it [froze Phosphor](help:plugin-turned-off), turn it back on in **Settings…**, **Plugins**.
- Nothing is asked when you start with [plugins off](help:plugins-off).
- A plugin loaded from a local file or folder is never swapped by this offer.
