---
title: Backing up your settings
group: more
summary: Export settings and Import settings save your preferences to a file and bring them to another browser.
keywords: backup, export settings, import settings, phosphor-settings.json, restore, another computer, move settings
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/settings.md#importexport
related: settings, general-settings, key-remapping, marketplace
order: 8
---
At the end of **Settings…**, **General**, **Import/export** saves your setup to a file. You can keep it as a backup or move it to a new machine.

## Export settings…

Click **Export settings…** to save `phosphor-settings.json`. It stores **General** picks, [custom keys](help:key-remapping), colors, tool choices, rulers, ghost mode, and display font. It also saves [glyph palettes](help:char-palette), color picks, loaded fonts, and plugin names. It skips your art, drawing rules, SOCIAL login, and plugin files.

## Import settings…

Click **Import settings…** to load a backup file back in. Values from the file overwrite yours. Missing keys stay as they are. Your saved keys replace old ones, and fonts add to your list without wiping old ones.

Once loaded, a list shows what changed and what skipped.

## When it doesn't seem to work

- "That file isn't a Phosphor settings file: nothing changed." means the file isn't a valid backup.
- New or invalid entries skip and note when a file came from a newer app build.
- Missing [Marketplace](help:marketplace) plugins show up in the list without auto-installing; click **Find in the Marketplace** to get them, or reload local ones by hand.
- A plugin theme or brush waits for its plugin and starts once you add it.
