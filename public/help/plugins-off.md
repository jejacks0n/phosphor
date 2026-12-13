---
title: Starting with plugins off
group: more
summary: Load Phosphor with plugins=off to get out of a theme or plugin that makes it unusable.
keywords: plugins off, plugins=off, troubleshooting, reload with plugins off, unreadable theme, recovery, safe mode
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/plugins.md#starting-with-plugins-off
related: plugins, plugin-turned-off, installing-plugins, plugin-themes
order: 13
---
If a theme makes Phosphor hard to read, or a plugin gets in the way, load it with `plugins=off` in its address.

## How

- On the web: `https://phosphor.work/?plugins=off`, or on a tab, `https://phosphor.work/ansi?plugins=off`.
- In the desktop app: **Help**, **Troubleshooting**, **Reload with Plugins Off**. With unsaved work it asks first, as any reload does.

## What you get

Phosphor starts with its own colors (the theme's base, Dark or Light) and keeps your choice of theme. **Settings…**, **Plugins** says "Plugins are off for this visit." There you can switch the plugin off or remove it; then load Phosphor again without `plugins=off`.

## When it doesn't seem to work

- With plugins off, a plugin that runs code can't be installed, and a file only a plugin opens isn't offered one.
- In the desktop app, that window stays without plugins. Once you've switched the plugin off or removed it, open a new window with **File**, **New Window**, which starts with them.
