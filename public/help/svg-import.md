---
title: Importing SVG
group: vector
summary: An .svg file comes in as editable shapes, never as a picture.
keywords: svg, import, open, drop, vector, clip path, mask, gradient, add to this drawing
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/vector.md#importing-svg
related: vector, clip-mask, vector-groups, opening
order: 8
---
An `.svg` file opens as editable shapes, never as a flat picture. You can move and scale its curves, edit points, recolor them, or animate them across frames.

## Opening and dropping an SVG

From the [start screen](help:start-screen), drop an `.svg` file or click **Choose a file** ([Opening](help:opening)). It opens as a new drawing on [VECTOR](help:vector). Dropping an `.svg` over an open drawing asks what to do. **Add to this drawing** places shapes selected on the current frame, while **Open as new project** starts fresh. In a [shared room](help:drawing-together), only **Add to this drawing** shows.

Art that would come closer than 2 grid pixels to the canvas's edges scales down to fit inside them. Smaller art keeps its size at one SVG unit per grid pixel. Either way, it's centered.

## What comes in

Everything lands in one [group](help:vector-groups) named after the file, in one [undo](help:undo) step. The file's nested groups stay inside it. Colors stay intact, so black shapes land black; recolor them with [Fill and stroke](help:fill-stroke).

Phosphor imports paths, boxes, circles, ovals, lines, polylines, and polygons. It keeps transforms, fills, strokes, and linear or radial gradients. Clip paths and binary masks come in as [clipped groups](help:clip-mask).

## What stays out

Text, images, filters, patterns, markers, stroke dashes (dashed lines become solid), and fading masks don't import. Convert text to paths in your vector app first. A message names anything skipped.

## When it doesn't seem to work

Files with over 1,000 shapes per frame, or over 500 points in one shape, import nothing and give the count. Files that aren't SVGs say so and change nothing.
