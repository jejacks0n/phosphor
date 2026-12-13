---
title: Saving and exporting
group: start
summary: Save a .pho project, or export the art as .ans, .png, .gif and more.
keywords: save, export, pho, ans, utf8ans, txt, png, gif, sauce, download, versions, close project
video: walkthrough@5:51
chapter: Exporting art
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/characters.md#saving-and-exporting
related: opening, keys
order: 2
---
The top of the settings panel is the project's: its name, then **Save** and **Export…**.

## Save

**Save** ([[Cmd+S]]) writes a `.pho` file: a PNG picture of your drawing with the project inside it, with every layer, the animation frames, vector shapes and settings. Any image viewer shows the picture, and Phosphor opens the file as the project. **Save As** is [[Shift+Cmd+S]].

## Export

**Export…** ([[Cmd+E]]) opens the Export dialog. It lists the **Still** formats (`.ans`, `.utf8ans`, `.txt`, `.xb`, `.bin`, `.png`, and any a plugin adds) and, with Animate on and more than one frame, the **Animated** ones.

- `.utf8ans` keeps every character. `.ans` is classic DOS CP437: the dialog lists each character it lacks, and what it becomes.
- Exported `.ans` and `.utf8ans` files end with a SAUCE record unless **Include SAUCE** is unchecked.

## Versions and closing

The project name is a menu of the five newest versions, then **All versions…**. The **×** after the name is **Close project**.

## When it doesn't seem to work

- Saving over the same file works in Chrome, Edge and other Chromium browsers; in Safari and Firefox every save is a download.
- While you draw in someone's room, Versions and Close project are off; Save and Export… work.
