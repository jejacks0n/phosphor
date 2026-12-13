---
title: Backing up your settings
group: more
summary: Export settings and Import settings save your preferences to a file and bring them to another browser.
keywords: backup, export settings, import settings, phosphor-settings.json, restore, another computer, move settings
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/settings.md#importexport
related: settings, general-settings, key-remapping, marketplace
order: 8
---
At the end of **Settings…**, **General**, **Import/export** saves your settings to a file you can restore later or take to another browser or computer.

## Export settings…

Writes `phosphor-settings.json`: the settings in General, your keys, your colors, the tools and their options, the rulers, the ghost, the font the art is drawn in, your character palettes and color favorites, fonts you loaded, and the names of the plugins installed. It leaves out your drawings, a drawing's own settings, your SOCIAL account and the plugins themselves.

## Import settings…

Reads one back. Each setting the file holds replaces yours; one it doesn't hold stays as it is. Your changed keys are replaced by the file's. The file's fonts are added to yours; none is taken away.

When it's done, a list says how many settings applied, and anything left out and why.

## When it doesn't seem to work

- "That file isn't a Phosphor settings file: nothing changed." The file isn't one.
- A setting Phosphor doesn't have, or a value it can't use, is left out and listed. A file from a newer Phosphor says so.
- A plugin the file names that isn't installed is listed, never installed. For one from the [Marketplace](help:marketplace), **Find in the Marketplace** opens it, searched. A plugin loaded from a file has to be loaded again.
- A plugin's theme or brush waits for the plugin, and applies once it's installed.
