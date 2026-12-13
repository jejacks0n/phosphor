---
title: Overwrite, Insert and Partial
group: tools
summary: How typing treats characters and paint already on the row.
keywords: overwrite, insert, partial, typing mode, typing, backspace, delete, insert key, alt+enter
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/characters.md#typing-text-directly
related: text, status-bar
order: 20
---
When you type in [Edit Mode](help:text), three modes decide what happens to the rest of the row. Press [[Insert]], [[Alt+Enter]] ([[Option+Enter]] on a Mac), or the mode button in the [status bar](help:status-bar) to cycle through them. Phosphor remembers your mode in this browser.

- **Overwrite** (the default) replaces the cell under the cursor without moving anything.
- **Insert** pushes the rest of the row right first, moving characters and paint together.
- **Partial** pushes only the row's characters right and leaves paint where it sits, so text slides over existing paint.

## Backspace and Delete

Both keys follow the active mode. In Insert, they pull the rest of the row left, paint and all. In Partial, they pull only the characters left. In Overwrite, [[Backspace]] writes a space and [[Delete]] pulls characters left.

Only the layer you're typing on shifts. All three modes work the same way on the [base layer](help:base-layer).

## What gets pushed off the edge

Anything Insert or Partial pushes past the right edge isn't lost. Pulling the row left again brings it back in order. Off-edge cells stay in memory while the drawing stays open at that width, and aren't saved in files.

## When it doesn't seem to work

The mode button in the status bar shows only in Edit Mode. You also can't type on a [hidden layer](help:layer-actions).
