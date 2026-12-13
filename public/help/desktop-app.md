---
title: The desktop app
group: more
summary: Phosphor as an app for macOS, Windows and Linux, and what's different from the browser.
keywords: desktop, app, electron, menu bar, windows, open recent, new window, thumbnails, quick look, updates, pho, download
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/desktop.md#the-desktop-app
related: desktop-rooms, saving, opening, plugins
order: 30
---
Drawing in the desktop app works just like the web app. **SOCIAL** skips logins and uses [rooms by address](help:desktop-rooms) instead of a lobby. The app won't update on its own. Click **Check for Updates…** to open the release page when you want.

## Menus and windows

**File** has **New Window**, **New from Clipboard**, **Open…**, **Open Recent**, **Save**, **Save As…**, **Export…**, **Versions…**, and **Close Project**. **Room** runs live rooms. **Help** holds the [command list](help:command-list), [shortcuts](help:keys), release notes, and [Report an Issue…](help:report-issue). **Plugins…** opens [Plugins settings](help:plugins).

**New Window** opens a fresh window on the start screen with its own art and room. Opening a file uses your start window if empty. If not, it opens a new window so your work stays safe. Files open elsewhere bring that window forward. Closing unsaved art asks **Close this window?**.

## Saving, previews, and data folders

**Save** writes back to your [`.pho` file](help:pho-files) after the first save. Double-clicking a `.pho` file opens it. macOS Finder and Quick Look preview `.pho` art. Linux `.deb` installs preview them too (AppImage uses a plain icon), and Windows sets up Explorer previews during install.

Autosaves, [versions](help:versions), fonts, plugins, and [settings](help:settings) live in `work.phosphor.app` inside your app data folder. On Windows, drop stubborn pics or `.nfo` files onto the window or use **Open…**. On Ubuntu 24.04+, use the `.deb` if the AppImage won't start.
