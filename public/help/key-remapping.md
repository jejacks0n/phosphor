---
title: Changing a command's key
group: more
summary: Settings > Keyboard: click a key to change it, add another, swap a clash, or put one back.
keywords: keyboard, keys, remap, change key, shortcut, rebind, reset, swap, clash, refused, add key, search
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/settings.md#keyboard
related: keys, settings, settings-backup
order: 7
---
**Keyboard**, the third tab of **Settings…**, lists every command's keys in the groups the shortcuts list (**?**) has. Each key is a chip. **Change keys…** in that list opens it.

## Changing keys

- **Click a key**: the chip says **Press keys…** and the next key you press, with any of Cmd, Ctrl, Alt and Shift, takes its place. Letters and digits are read by where they sit on the keyboard, so Option's characters on a Mac don't matter. Escape, or a click anywhere else, stops listening and changes nothing.
- **+ Add** gives the command another key; the **×** on a chip takes one away.
- **Reset** on a changed command gives it its own keys back. **Reset all** does that for every command.
- **Search commands or keys** finds a row by its words or by a key.

## A clash

A key another command has says "*key* is taken by *command*", with **Swap** and **Cancel**. Swap gives you the key and gives the other command the key you replaced, unless it couldn't have it.

## Keys that are refused

The row says why: a key that does its own work (the arrows, Escape, Enter, Tab and others), the browser's or the desktop menu's own, a key that needs Ctrl or Alt for a command that works while you type, or Ctrl+Alt, which is AltGr on many keyboards. A command can always have its own default back.

Keys shown with a lock stay where they are.

## When it doesn't seem to work

- Changed keys are yours alone, in this browser, and a Mac's are kept apart from other computers'. A room never sees them.
- A key you gave a plugin's brush is kept while the plugin is off, and works again when it's back.
- A key you gave a command that works while you type is no longer typed in Edit Mode.
