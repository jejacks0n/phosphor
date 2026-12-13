---
title: Where a plugin's parts appear
group: more
summary: Where a plugin's solvers, brushes, shapes, filters and formats show up in the app.
keywords: plugin, solver, brush, shape, filter, format, choose characters, toolbar, export, open, plugin chip, parts
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/plugins.md
related: plugins, installing-plugins, marketplace, by-shape, export
order: 12
---
A [plugin](help:plugins) script can add five kinds of parts. **Installed** shows part counts (like "1 brush") once loaded. Parts only show while the plugin is **On**.

## Solvers, brushes, and shapes

**Solvers** join **Choose characters** as a kind of [By shape](help:by-shape). **Brushes** sit in the toolbar after built-in tools, past a line. Their tooltips show the brush name, plugin name, and shortcut, and options show in the bar.

**Shapes** join the [Shape](help:vshape) row on **VECTOR** after built-in shapes. What you draw is a standard editable path.

## Filters and file formats

**Filters** sit in groups under [Image filters](help:image-filters) with a **PLUGIN** chip, fold arrow, and **Reset** when your [base layer](help:base-layer) holds an image. **Formats** add endings to the [open box](help:opening) and show up in [Export](help:export) marked **PLUGIN**.

## When it doesn't seem to work

- A plugin switched **Off** adds nothing; switch it **On** in **Settings…**, **Plugins**, **Installed**.
- In a [shared room](help:rooms), plugin solvers, brushes, shapes, and filters stay off. Brushes switch to Brush, shapes draw a Rectangle, and only formats still work.
- Hosting a room locks while art holds plugin filter values, so reset the filter first.
- Saved art keeps short links to parts; without that plugin, solvers use By shape and filters skip. For color limits on export, see [when Export refuses](help:export-refused).
