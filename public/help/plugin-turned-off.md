---
title: A plugin that is off after freezing Phosphor
group: why
summary: A plugin whose script froze the page starts off the next time, with a note on its row.
keywords: plugin, off, froze, stopped responding, hang, frozen, turned off, crashed, freeze, switch on
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/plugins.md#when-a-script-stops-phosphor
related: plugins, installing-plugins, plugins-off, cant-open-file
order: 4
---
If a [plugin](help:plugins) script freezes Phosphor, it starts off on the next visit. Its row under **Settings…**, **Plugins**, **Installed** warns that the plugin stopped Phosphor responding last time, so it's off.

## How Phosphor tracks freezes

Phosphor sets a mark while loading a script, and on the first run in a session of any solver, brush, shape, or filter. The mark clears once it ends. A frozen tab leaves that mark behind. File formats set the mark each time they claim, read, write, or take notes on a file.

## Turning it back on or removing it

Click **On** on the row to try again. If it still hangs, Phosphor turns it off again next time. You can also leave it off or click {{trash}} **Remove**. If Phosphor locks up before you reach [Settings](help:settings), [start with plugins off](help:plugins-off).

## When it doesn't seem to work

Opening a file claimed by that plugin tells you why it's off instead of offering to turn it on; see [A file Phosphor can't open](help:cant-open-file). Other notes on a row point to bugs in the script or shader, not a freeze.
