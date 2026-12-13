---
title: Opening a picture or a file
group: start
summary: Drop or choose a picture, a project or an ANSI file, or start a blank canvas.
keywords: open, file, picture, image, ansi, project, pho, blank canvas, drop, start screen, edit artwork, draw on top
video: walkthrough@0:50
chapter: Opening files
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#opening-ansi-and-text-files
related: saving, layers, base-layer, start-screen, new-from-clipboard, cant-open-file, flatten-layers
order: 1
star: true
---
With nothing open you're on the start screen. Drop a file anywhere inside the dashed line, use **Choose a file** ([[Cmd+O]]), or use **Start with a blank canvas**. On a phone there is no line, only the two buttons.

## Pictures and projects

A picture is turned into character cells on the base layer. A `.pho` project opens as the whole project, with every layer, frame and setting.

## ANSI and text files

An ANSI or text file (`.ans`, `.utf8ans`, `.xb`, `.bin`, `.asc`, `.txt`, `.nfo`, `.diz`) asks what to do with the art:

- **Edit artwork**: the art goes on a drawing layer over a plain black base, as if you'd drawn it.
- **Draw on top**: the art is the base layer, and what you draw goes on top of it.
- **Open as an image**: the art is drawn into the source image, so the image filters and color sliders work on it.
- **Cancel** opens nothing.

## When it doesn't seem to work

- A file Phosphor can't read may be offered to a plugin that opens it, such as the Synchronet plugin's `.msg` files.
