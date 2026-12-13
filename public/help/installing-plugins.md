---
title: Installing and managing plugins
group: more
summary: Install from a file or folder, answer the question, then switch on and off, reload, update or remove.
keywords: install, plugin, file, folder, zip, allow, follow file, reload, update, replace, remove, on, off, trash, installed
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/plugins.md#installing-a-plugin
related: plugins, marketplace, plugin-turned-off, plugins-off, plugin-themes
order: 10
---
**Installed**, the second tab in **Settings…**, **Plugins**, lists every [plugin](help:plugins) you add. Each row shows its name, version, author, parts, source, and an **On** / **Off** switch.

## Adding from files or folders

Click **Install from a file…** for a `.zip` or `phosphor-plugin.json`. Click **Install from a folder…** for a folder, or drop either on the window. Put any script next to its manifest in a `.zip` or folder.

Phosphor asks first. It shows the name, who made it, and what it adds. Theme add-ons note "Runs no code." Script add-ons run code in Phosphor, so trust the source first. **Cancel** skips install.

## Managing installed add-ons

Flip **On** or **Off** to pause an add-on without deleting it. Click **Read more** for details, or {{trash}} **Remove** to delete it.

**Update** shows when the [Marketplace](help:marketplace) has a new build. Matching IDs ask before swapping while keeping your on or off pick. Chrome and Edge show **Reload** and **Follow file** for local files (reloading on each save). If new code arrives, pick **Allow** or **Not now**.

## When it doesn't seem to work

- "That file isn't a readable .zip.", "There is no phosphor-plugin.json at the top of that, or one folder down.", or "That file is too big for a plugin." blocks bad files.
- Bad scripts fail checks and leave old builds intact.
- Plugins stay in this browser alone.
- Code add-ons can't install with [plugins off](help:plugins-off), and add-ons that [froze Phosphor](help:plugin-turned-off) start off until enabled.
