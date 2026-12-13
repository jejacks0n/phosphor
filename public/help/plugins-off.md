---
title: Starting with plugins off
group: more
summary: Load Phosphor with plugins=off to get out of a theme or plugin that makes it unusable.
keywords: plugins off, plugins=off, troubleshooting, reload with plugins off, unreadable theme, recovery, safe mode
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/plugins.md#starting-with-plugins-off
related: plugins, plugin-turned-off, installing-plugins, plugin-themes
order: 13
---
If a [plugin](help:plugins) theme makes screens hard to read, or code breaks the app, start Phosphor with `plugins=off` in the web link.

## Starting without plugins

In a browser, open `https://phosphor.work/?plugins=off`. You can also add `?plugins=off` to a tab link like `/ansi?plugins=off`. In the [desktop app](help:desktop-app), click **Help**, **Troubleshooting**, **Reload with Plugins Off**. Like any reload, it asks first when you have unsaved art.

## Fixing plugins and restarting

Phosphor starts in Dark or Light and keeps your saved [theme pick](help:plugin-themes). **Settings…**, **Plugins** says "Plugins are off for this visit." Turn the bad plugin off or delete it there. Then load again without `plugins=off`.

In the desktop app, that window stays free of plugins until closed, so open **File**, **New Window** next. While plugins are off, you can't add code plugins or get offers to [open unknown files](help:cant-open-file) with plugins.
