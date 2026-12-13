---
title: Overwrite, Insert and Partial
group: tools
summary: How typing treats what's already on the row.
keywords: overwrite, insert, partial, typing mode, typing, backspace, delete, insert key, alt+enter
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/characters.md#typing-text-directly
related: text, status-bar
order: 20
---
While you type in [Edit Mode](help:text), three modes decide what happens to the rest of the row. [[Insert]], [[Alt+Enter]] ([[Option+Enter]] on a Mac, which has no Insert key), or the mode's button in the status bar goes to the next: Overwrite, Insert, Partial, and round again. The mode is kept in your browser.

- **Overwrite** (the start) replaces the cell under the cursor and moves nothing.
- **Insert** pushes the rest of the row right first, its characters and its paint together.
- **Partial** pushes the row's characters right and leaves its paint where it is, so text slides along over what's painted under it.

## Backspace and Delete

They follow the mode. In Insert they pull the rest of the row left, paint and all; in Partial, its characters alone. In Overwrite, [[Backspace]] leaves a space and [[Delete]] pulls the characters left.

Only the layer you're typing on moves. The modes work the same way on the base.

## What's pushed off the edge

Whatever Insert or Partial pushes past the right edge isn't lost: pulling the row left again brings it back, in order. It's remembered only while the drawing stays open at that width, and isn't saved.

## When it doesn't seem to work

- The status bar's mode button shows only in Edit Mode.
- You can't type on a hidden layer.
