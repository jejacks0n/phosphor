---
title: Installing and managing plugins
group: more
summary: Install from a file or folder, answer the question, then switch on and off, reload, update or remove.
keywords: install, plugin, file, folder, zip, allow, follow file, reload, update, replace, remove, on, off, trash, installed
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/plugins.md#installing-a-plugin
related: plugins, marketplace, plugin-turned-off, plugins-off, plugin-themes
order: 10
---
**Installed**, the second button in **Settings…**, **Plugins**, lists your plugins: name, version, who made it, what it adds, where it came from and a switch.

## Installing

- **Install from a file…** takes a `.zip` or a `phosphor-plugin.json`; **Install from a folder…** takes a folder. You can also drop one on the dialog. A file that names a script needs the script beside it, so use a folder or a `.zip`.
- Before anything is installed, it asks "Install *name* *version*?", by whom, and what it adds. A plugin with only themes says "Runs no code." One with a script says it runs code in Phosphor: install it only if you trust where it came from. **Cancel** leaves nothing behind.

## Each row

- **On** and **Off** switches it. Off, nothing of it is offered.
- The trash can asks "Remove *name*?" and then forgets it.
- **Update** appears when the Marketplace has a higher version; installing a plugin you already have asks "Replace *old* with *new*?" and keeps its On or Off.
- **Read more** opens a plugin's detail view.
- **Reload** and **Follow file** appear on a plugin installed from a file or folder in Chrome or Edge. Reload reads it again; Follow file reads it again after each save.
- **Allow** and **Not now**: a reload that makes a plugin start running code asks "*name* now runs code. Allow?" first.

## When it doesn't seem to work

- "That file isn't a readable .zip.", "There is no phosphor-plugin.json at the top of that, or one folder down." or "That file is too big for a plugin.": the file is refused, and the dialog says why.
- A script that fails its checks keeps nothing, and an older version stays as it was.
- A plugin is kept in the browser you installed it in, nowhere else.
- With [plugins off](help:plugins-off), a plugin that runs code can't be installed.
- A plugin that [froze Phosphor](help:plugin-turned-off) is off until you switch it on.
