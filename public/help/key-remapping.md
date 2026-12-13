---
title: Changing a command's key
group: more
summary: Settings > Keyboard: click a key to change it, add another, swap a clash, or put one back.
keywords: keyboard, keys, remap, change key, shortcut, rebind, reset, swap, clash, refused, add key, search
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/settings.md#keyboard
related: keys, settings, settings-backup
order: 7
---
**Keyboard**, the third tab in [Settings](help:settings), lists every command in the same groups as the [shortcuts list](help:keys) (**?**). Each shortcut appears as a chip. You can also click **Change keys…** in the shortcuts list to jump straight here.

## Changing, adding, and resetting keys

Click any key chip until it says **Press keys…**, then press your new key with any mix of Cmd, Ctrl, Alt, and Shift. Letters and digits follow physical key positions, so Mac Option symbols don't interfere. Press [[Esc]] or click away to cancel.

Click **+ Add** for a second shortcut, or **×** on a chip to drop one. Use **Reset** on a row to restore its default keys, or **Reset all** for everything. Use **Search commands or keys** to filter by name or shortcut.

## Clashes and locked keys

If another command uses that key, Phosphor shows which command already has it with **Swap** and **Cancel**. **Swap** trades the two shortcuts unless the other command can't take your old key.

Keys shown with {{lock}} a lock stay put. Phosphor refuses arrow keys, [[Esc]], [[Enter]], [[Tab]], browser or desktop menu shortcuts, typing-safe commands missing Ctrl or Alt, and Ctrl+Alt (AltGr on many keyboards). A command can always take its own default key back.

## When it doesn't seem to work

- Custom keys stay in your browser alone, Mac keys apart from others, and [rooms](help:rooms) never see them.
- A shortcut you give a [plugin](help:plugin-parts) brush stays saved while the plugin is off and works again when turned back on.
- A key given to a typing command stops typing that letter while in [Edit Mode](help:text).
