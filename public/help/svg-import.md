---
title: Importing SVG
group: vector
summary: An .svg file comes in as editable shapes, never as a picture.
keywords: svg, import, open, drop, vector, clip path, mask, gradient, add to this drawing
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/vector.md#importing-svg
related: vector, clip-mask, vector-groups, opening
order: 8
---
An `.svg` file comes in as shapes, so its curves stay editable: move and scale them, drag their points, recolor them or change them frame to frame.

## Where it goes

- From the start screen, drop an `.svg` file or pick one with **Choose a file**: it opens as a new drawing on VECTOR, named for the file.
- Over a drawing, dropping one asks. **Add to this drawing** puts its shapes on VECTOR on the current frame, selected and ready to place; **Open as new project** replaces the current artwork. In a room, only Add is offered.
- Art bigger than the canvas is scaled down to fit and centered. Art that fits keeps its size, one SVG unit to a grid pixel.

## What you get

- Everything lands in one group named after the file, with the file's own groups inside it, so the whole import moves and recolors as one. It's one undo step.
- The file's colors stay: black art lands black. Recolor with **Fill** and **Stroke**.
- Paths, rectangles, circles, ellipses, lines, polylines and polygons, with their transforms, fills, strokes and linear and radial gradients.
- A clip path comes in as a [clipped group](help:clip-mask). So does a mask that only shows or hides.

## What doesn't come in

Text, images, filters, patterns, markers and dashes (a dashed line comes in solid), and a mask that fades. A message says what was left out. Convert text to paths in your vector software first.

## When it doesn't seem to work

- A file with more than 1,000 shapes on the frame, or more than 500 points in one shape, brings nothing in; the message says how many it has.
- A file that isn't an SVG says so and changes nothing.
