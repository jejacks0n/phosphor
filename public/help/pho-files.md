---
title: .pho files
group: files
summary: A .pho is a PNG with your project inside: any viewer shows the picture, Phosphor opens it all.
keywords: pho, project, save, png, thumbnail, cat, terminal, 16colo.rs
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/pho.md
related: saving, opening, export-png, desktop-app
order: 11
---
**Save** writes a `.pho` file. It's a valid PNG, so any image viewer, browser or file manager shows the drawing as a picture, and Phosphor opens it as the whole project: every layer, frame, vector shape and setting, and the SAUCE tab.

## What's in it

- The picture is the drawing as **PNG** would write it with **Hard-edged** picked, showing the frame you were on. A very large drawing's picture is cut off at the bottom; the project inside is whole.
- A bitmap font is part of the project. The display font and the rulers' guides aren't; they stay in your browser.
- A `.pho` renamed to `.png` is still the same file, and Phosphor opens it as the project.

## In a terminal

Print one with `cat drawing.pho` and the terminal shows the drawing in color, as its `.utf8ans` export would, and leaves the terminal as it was. A drawing wider than the terminal wraps.

This makes the file a little bigger. The **Show the drawing when printed in a terminal** checkbox in the Save dialog turns it off: the file is smaller, and copies of Phosphor from before it can open it. The choice is kept for the next Save.

## When it doesn't seem to work

- A terminal that reads escape sequences its own way may show some of the PNG's bytes.
- Autosave and Versions keep the project without a picture.
