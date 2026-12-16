---
title: Changing a command's key
group: more
summary: Settings > Keyboard: click a key to change it, add another, swap a clash, or put one back.
keywords: keyboard, keys, remap, change key, shortcut, rebind, reset, swap, clash, refused, add key, search
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/settings.md#keyboard
related: keys, settings, settings-backup
order: 7
---
**Keyboard**, the third tab in [Settings](help:settings), lists every command in the same groups as the [command list](help:command-list), plus the locked keys. Each shortcut shows as a chip. You can also edit a command's first key right inside the command list.

## Changing, adding, and resetting keys

Click any key chip until it says **Press keys…**. Press your new key with any mix of Cmd, Ctrl, Alt, and Shift. Letters and numbers track physical key spots, so Mac Option symbols won't get in the way. Press [[Esc]] or click away to cancel.

Click **+ Add** for another shortcut, or **×** on a chip to clear one. Click **Reset** on a row to restore defaults, or **Reset all** for everything. Type in **Search commands or keys** to filter by name or key.

## Clashes and locked keys

If another command uses that key, Phosphor shows which command holds it, with **Swap** and **Cancel**. **Swap** trades the two keys unless the other command refuses your old key.

Keys shown with {{lock}} a lock stay put. Phosphor blocks arrow keys, [[Esc]], [[Enter]], [[Tab]], browser or desktop menu keys, typing keys without Ctrl or Alt, and Ctrl+Alt (AltGr on many keyboards). A command can always take its own default key back.

## When it doesn't seem to work

- Custom keys stay in this browser alone. Mac keys keep apart from others, and [rooms](help:rooms) never see them.
- Keys you set on a [plugin](help:plugin-parts) brush stay saved while the plugin is off and return when enabled.
- A key given to a typing command stops typing that glyph in [Edit Mode](help:text).
