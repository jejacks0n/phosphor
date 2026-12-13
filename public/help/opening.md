---
title: Opening a picture or a file
group: start
summary: Drop or choose a picture, a project, or an ANSI file, or start a blank canvas.
keywords: open, file, picture, image, ansi, project, pho, blank canvas, drop, start screen, edit artwork, draw on top
video: walkthrough@0:50
chapter: Opening files
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#opening-ansi-and-text-files
related: saving, layers, base-layer, start-screen, new-from-clipboard, cant-open-file, flatten-layers
order: 1
---
With nothing open, you're on the [start screen](help:start-screen). Drop a file inside the dashed line, click **Choose a file** ([[Cmd+O]]), or click **Start with a blank canvas**. On a [phone](help:phone), there is no drop line, only the two buttons.

## Pictures and projects

A picture turns into character cells on the [base layer](help:base-layer). A `.pho` [project file](help:pho-files) opens with all its layers, frames, and settings.

## ANSI and text files

When you open an ANSI or text file (`.ans`, `.utf8ans`, `.xb`, `.bin`, `.asc`, `.txt`, `.nfo`, `.diz`), Phosphor asks how to load it:

- **Edit artwork** puts the art on a [drawing layer](help:drawing-layers) over a black base, as if you drew it.
- **Draw on top** makes the art your base layer, so anything you draw goes over it.
- **Open as an image** draws the art into the base image, so [sliders](help:sliders) and [image filters](help:image-filters) work on it.
- **Cancel** opens nothing.

## When a file won't open

If Phosphor [can't read a file](help:cant-open-file), a [plugin](help:plugins) may still handle it. For example, the Synchronet plugin opens `.msg` files.
