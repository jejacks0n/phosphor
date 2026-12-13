---
title: The picture changed but the canvas didn't
group: why
summary: A slider moved the base but a layer above or pinned cells hide it.
keywords: covered, base, pinned, hidden, layer above
related: nothing-changed, paint-hidden, layers
order: 4
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#pinned-characters
---
The sliders change the base layer's picture. What you see is every layer together, so a change on the base can be hidden.

## A layer above

A layer above the base covers the cells it draws in. The base changed underneath; hide or move that layer to see it.

## Pinned characters

The base keeps pinned characters: cells whose character the converter keeps. Writing cells on the base (typing, the Pencil's lines, Shapes, a paste, Set FG and Set BG) pins them, so a new seed or character set doesn't change them.

## The base's eye

Hiding the base hides the picture, its pixels and its pinned characters, leaving black.

## When it doesn't seem to work

- **Exact edits** painted on the base are laid over the converted picture and aren't put through the image filters.
