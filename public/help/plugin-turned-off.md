---
title: A plugin that is off after freezing Phosphor
group: why
summary: A plugin whose script froze the page starts off the next time, with a note on its row.
keywords: plugin, off, froze, stopped responding, hang, frozen, turned off, crashed, freeze, switch on
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/plugins.md#when-a-script-stops-phosphor
related: plugins, installing-plugins, plugins-off, cant-open-file
order: 4
---
If a plugin's script makes the page stop responding, Phosphor notices the next time it starts. That plugin is off, and its row in **Settings…**, **Plugins**, **Installed** says "*Name* stopped Phosphor responding last time, so it's off."

## How it knows

While a plugin's script loads, and the first time in a visit that a solver, brush, shape or filter does its work, Phosphor marks the plugin as running and takes the mark off when that's done. A page that froze leaves the mark behind. A plugin's file formats are marked every time they read, write, take notes or claim a file.

## What to do

- Switch it **On** again from its row if you want to try it. If it freezes again, it will be turned off again.
- **Remove** it with the trash can, or leave it off.
- If the page freezes before you can reach Settings, [start with plugins off](help:plugins-off).

## When it doesn't seem to work

- A file that only that plugin opens says the plugin is off for this reason instead of offering to turn it on; see [a file Phosphor can't open](help:cant-open-file).
- Another message on a plugin's row (a script that failed, a shader that didn't build) is that plugin's own problem, not this one.
