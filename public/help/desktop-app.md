---
title: The desktop app
group: more
summary: Phosphor as an app for macOS, Windows and Linux, and what's different from the browser.
keywords: desktop, app, electron, menu bar, windows, open recent, new window, thumbnails, quick look, updates, pho, download
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/desktop.md#the-desktop-app
related: desktop-rooms, saving, opening, plugins
order: 30
---
Drawing in the app works as it does in the browser. What's different is **SOCIAL**: no lobby, account or sign-in ([rooms by address](help:desktop-rooms)). The app doesn't update itself: **Check for Updates…** offers the newest release's download page, only when you choose it.

## The menu bar

**File** has **New Window**, **New from Clipboard**, **Open…**, **Open Recent**, **Save**, **Save As…**, **Export…**, **Versions…** and **Close Project**. **Room** starts, joins and leaves rooms. **Help** has the command list, keyboard shortcuts, release notes and **Report an Issue…**. **Plugins…** opens Settings on Plugins.

## Windows

**New Window** opens another window on the start screen; each window is its own drawing and can be in a room of its own. Opening a file never replaces your drawing: it opens in the window you're in when that one is on the start screen, and in a new window otherwise. A project already open in a window brings that window to the front. Closing a window with unsaved changes asks **Close this window?**.

## Files

**Save** writes a project straight back to its `.pho` file, after asking where the first time. Double-click a `.pho` to open it. On macOS, Finder and Quick Look preview it as the picture it holds, and so do file managers on Linux with the `.deb` (the AppImage shows a plain icon). On Windows the installer asks Explorer to do the same for its thumbnails. Your autosaves, versions, fonts, plugins and settings live in a folder named `work.phosphor.app` in your system's folder for apps' data.

## When it doesn't seem to work

- On Windows, some pictures and `.nfo` files open only with **Open…** or by dropping them on the window.
- On Ubuntu 24.04 and later, use the `.deb`: the AppImage may not start.
