---
title: Where a plugin's parts appear
group: more
summary: Where a plugin's solvers, brushes, shapes, filters and formats show up in the app.
keywords: plugin, solver, brush, shape, filter, format, choose characters, toolbar, export, open, plugin chip, parts
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/plugins.md
related: plugins, installing-plugins, marketplace, by-shape, export
order: 12
---
A plugin with a script can add five kinds of part. Installed shows how many of each a plugin has ("1 brush"), once its script is loaded. They appear only while the plugin is **On**.

- **Solvers**: ways to choose characters, in the **Choose characters** list. A solver is a kind of [By shape](help:by-shape).
- **Brushes**: tools in the toolbar after the built-in ones, past a divider. A brush's tooltip is its name and its plugin's, with its key. Its options show in the options row.
- **Shapes**: more kinds in the Shape tool's row on VECTOR, after the built-in ones. What you draw is an ordinary path.
- **Filters**: a group each in the settings column after **Image filters**, with a **PLUGIN** chip, a fold and **Reset**. They show where Image filters show: with the base picked and a picture.
- **Formats**: files Phosphor can open and export. Their extensions join the open picker, and the Export dialog lists them marked **PLUGIN**.

## When it doesn't seem to work

- A plugin that's off offers nothing. Turn it on in **Settings…**, **Plugins**, **Installed**.
- In a room, plugin solvers, brushes, shapes and filters aren't offered: a brush in use is swapped for the Brush, and a shape draws a Rectangle. Formats work.
- Hosting a room is refused while the drawing holds a plugin filter's values; reset the filter first.
- A drawing made with a part keeps a short reference to it, so one opened without the plugin shows By shape in a solver's place and the picture without a filter.
- A format that refuses the drawing's palette: see [when Export refuses](help:export-refused).
