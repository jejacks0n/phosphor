---
title: Versions
group: files
summary: Go back to an earlier snapshot that autosave kept in your browser.
keywords: versions, autosave, restore, go back, undo, history, all versions, before restore, as opened, backup
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/characters.md#automatic-browser-backups
related: saving, start-screen
order: 12
video: https://vimeo.com/1256011372
poster: versions.jpg
---
Phosphor autosaves your work in your browser as you draw. Click your project name at the top of the settings panel to see **Go back to**. It lists your five newest snapshots by age, like **18 mins ago**. Click **All versions…** to open **Versions**, showing each snapshot's time, size, and **Restore** button.

## What snapshots are kept

Phosphor keeps up to 20 snapshots, saving at most every 5 minutes while you work. When you first edit an opened file, Phosphor saves an **As opened** snapshot among the 20 so you can return to how it opened. Restoring a snapshot saves a **Before restore** snapshot first, so you can undo a restore.

## Not a real save

Versions live in browser storage. Clearing site data deletes them, and Safari can clear storage after seven days without a visit. [Save](help:saving) a `.pho` file to keep your work safe.

## When it doesn't seem to work

- Versions turn off while you draw in a [shared room](help:drawing-together).
- Before the first snapshot saves, the menu shows only **All versions…** and the dialog says "No snapshots saved yet."
- Versions restore the whole drawing. To step back one edit, use [Undo](help:undo).
