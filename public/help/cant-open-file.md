---
title: A file Phosphor can't open
group: why
summary: A file Phosphor can't read may be opened by a plugin, which it offers to turn on, update or install.
keywords: open, can't open, cannot open, unsupported, file, format, plugin offer, turn on and open, install and open, msg, synchronet
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/plugins.md#when-someone-opens-your-file-first
related: opening, plugins, marketplace, plugin-turned-off, plugins-off
order: 2
---
Phosphor reads pictures, `.pho` projects, SVGs and art files (`.ans`, `.utf8ans`, `.asc`, `.txt`, `.nfo`, `.diz`, `.xb`, `.bin`). For any other file it looks for a [plugin](help:plugins) that opens that kind, and asks before it does anything.

## The question

Nothing of a plugin's script runs until you answer. It asks, in this order:

1. **Turn on and open**: you have a plugin that opens it, and it's off.
2. **Update and open**: the Marketplace has a newer version of a plugin you have from there, which opens it.
3. **Install and open**: a plugin in the [Marketplace](help:marketplace) opens it. Phosphor's own (**Official**) plugins are offered first; if one isn't Phosphor's own, the question says so, and with several plugins it asks which.

The question shows what the plugin is, where it's from and, if it has a script, that it runs code. Then the file opens as if the plugin had always been there. **Not now** and Escape do nothing more.

## When it doesn't seem to work

- "Phosphor cannot open" the file, with the list of formats it does read: no plugin on the Marketplace opens that extension.
- It adds "The Marketplace couldn't be reached": Phosphor couldn't look for a plugin. Try again later.
- It adds that a plugin opens it, but is off because it [stopped Phosphor responding](help:plugin-turned-off): turn it back on in **Settings…**, **Plugins**.
- Nothing is asked when Phosphor was started with [plugins off](help:plugins-off).
- A plugin you installed from a file or folder is never replaced by the offer.
