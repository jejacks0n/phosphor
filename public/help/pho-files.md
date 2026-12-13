---
title: .pho files
group: files
summary: A .pho is a PNG with your project inside: viewers show a picture, Phosphor opens it all.
keywords: pho, project, save, png, thumbnail, cat, terminal, 16colo.rs
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/pho.md
related: saving, opening, export-png, desktop-app
order: 11
---
[Save](help:saving) writes a `.pho` file. It's a valid PNG, so image viewers, browsers, and file managers show your art as a picture. Phosphor opens the same file as a full project. It keeps all [layers](help:layers), frames, [vector shapes](help:vector), settings, and the [SAUCE](help:sauce) tab.

## What's inside

The PNG picture matches a **Hard-edged** [PNG export](help:export-png) of the current frame. Very tall drawings crop the bottom of that preview, while the saved project stays whole. A [bitmap font](help:fonts-page) saves inside the project. Your display font and [rulers and guides](help:rulers-guides) stay in your browser. Renaming `.pho` to `.png` keeps the project intact.

## Printing in a terminal

Running `cat drawing.pho` in a [terminal](help:terminal-looks-wrong) prints the art in color like a `.utf8ans` file and resets the terminal after. Art wider than the terminal wraps.

Adding terminal output makes the file a bit larger. Uncheck **Show the drawing when printed in a terminal** in the Save dialog for smaller files that older builds can open. Your choice saves for the next Save.

## When it doesn't seem to work

Terminals that handle escape codes differently may print a few PNG bytes. Autosave and [Versions](help:versions) keep your project without a PNG picture.
